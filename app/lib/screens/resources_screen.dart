import 'dart:async';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../theme.dart';
import '../widgets/common.dart';

/// Manage downloadable voices, voice packs, the renderer browser, built-in tools, and the data folder.
class ResourcesScreen extends StatefulWidget {
  const ResourcesScreen({super.key, this.initial});
  final Json? initial;
  @override
  State<ResourcesScreen> createState() => _ResourcesScreenState();
}

class _ResourcesScreenState extends State<ResourcesScreen> {
  Json? data;
  String? error;
  Timer? poll;

  @override
  void initState() {
    super.initState();
    if (widget.initial != null) {
      data = widget.initial;
    } else {
      _load();
    }
  }

  @override
  void dispose() {
    poll?.cancel();
    super.dispose();
  }

  Future<void> _load({bool refreshProjects = false}) async {
    try {
      final s = Scope.read(context);
      final r = await s.api!.resources();
      if (!mounted) return;
      final job = r['job'] as Json?;
      final running = job?['state'] == 'running';
      setState(() {
        data = r;
        error = null;
      });
      if (running) _ensurePolling();
      if (refreshProjects) await s.refreshProjects();
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  void _ensurePolling() {
    if (poll?.isActive == true) return;
    poll = Timer.periodic(const Duration(milliseconds: 1400), (_) async {
      try {
        final s = Scope.read(context);
        final r = await s.api!.resources();
        if (!mounted) return;
        final job = r['job'] as Json?;
        setState(() => data = r);
        if (job == null || job['state'] != 'running') {
          poll?.cancel();
          PaintingBinding.instance.imageCache.clear();
          if (job?['state'] == 'error') {
            toast(context, '${job?['error'] ?? 'Task failed'}', error: true);
          } else {
            toast(context, 'Updated');
          }
          await s.refreshProjects();
        }
      } on ApiException {
        // transient
      }
    });
  }

  bool get _busy => (data?['job'] as Json?)?['state'] == 'running';

  Future<void> _install(String id, {Json params = const {}}) async {
    try {
      final j = await Scope.read(context).api!.installResource(id, params: params);
      if (!mounted) return;
      setState(() => data = {...?data, 'job': j});
      _ensurePolling();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _remove(String id, {Json params = const {}, String? confirmText}) async {
    if (confirmText != null) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Remove?'),
          content: Text(confirmText),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Remove')),
          ],
        ),
      );
      if (ok != true || !mounted) return;
    }
    try {
      final r = await Scope.read(context).api!.removeResource(id, params: params);
      if (!mounted) return;
      setState(() => data = r);
      toast(context, 'Removed');
      await Scope.read(context).refreshProjects();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _changeDataDir() async {
    final cur = '${data?['dataDir'] ?? ''}';
    final ctrl = TextEditingController(text: cur);
    var move = true;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => AlertDialog(
          title: const Text('Data folder'),
          content: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 460),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Models, voices and the renderer browser live here, separate from your project files.'),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: TextField(controller: ctrl, decoration: const InputDecoration(labelText: 'Folder path'))),
                if (!kIsWeb) ...[
                  const SizedBox(width: 8),
                  IconButton(
                    tooltip: 'Browse…',
                    onPressed: () async {
                      final picked = await FilePicker.pickDirectory();
                      if (picked != null && picked.scheme != 'content') {
                        set(() => ctrl.text = picked.scheme == 'file' ? picked.toFilePath() : picked.toString());
                      }
                    },
                    icon: const Icon(Icons.folder_open),
                  ),
                ],
              ]),
              const SizedBox(height: 10),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Move existing downloads'),
                subtitle: const Text('Copy your current voices and models to the new folder and remove the old copy.'),
                value: move,
                onChanged: (v) => set(() => move = v),
              ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Apply')),
          ],
        ),
      ),
    );
    if (ok != true || !mounted) return;
    final to = ctrl.text.trim();
    if (to.isEmpty) return;
    try {
      final j = await Scope.read(context).api!.moveDataDir(to, move: move);
      if (!mounted) return;
      setState(() => data = {...?data, 'job': j});
      _ensurePolling();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _browsePiper() async {
    await showSheet(context, (_) => _PiperCatalogSheet(
      onInstall: (key) {
        Navigator.pop(context);
        _install('piper-voices', params: {'key': key});
      },
    ));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final items = ((data?['items'] as List?) ?? const []).cast<Json>();
    final job = data?['job'] as Json?;
    final primary = items.where((it) => it['id'] != 'tools').toList();
    final toolsItems = items.where((it) => it['id'] == 'tools').toList();
    final kokoroMissing = items.any((it) => it['id'] == 'kokoro-model' && it['status'] != 'installed');
    final browserMissing = items.any((it) => it['id'] == 'browser' && it['status'] != 'installed');
    return Scaffold(
      appBar: AppBar(
        title: const Text('Resources & models'),
        actions: [IconButton(tooltip: 'Refresh', onPressed: () => _load(), icon: const Icon(Icons.refresh))],
      ),
      body: data == null
          ? Center(child: error != null ? Padding(padding: const EdgeInsets.all(24), child: Text(error!)) : const CircularProgressIndicator())
          : ListView(children: [
              Constrained(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (job != null && (job['state'] == 'running' || job['state'] == 'error')) ...[
                    _JobBanner(job: job),
                    const SizedBox(height: 12),
                  ],
                  if (kokoroMissing || browserMissing) ...[
                    Section(
                      title: 'Recommended setup',
                      help: 'Install the essentials needed for natural voiced videos and frame rendering.',
                      trailing: const Pill('Action needed', color: Palette.warn),
                      child: Wrap(spacing: 8, runSpacing: 8, children: [
                        if (kokoroMissing)
                          FilledButton.icon(
                            onPressed: _busy ? null : () => _install('kokoro-model', params: {'variant': 'small'}),
                            icon: const Icon(Icons.record_voice_over_outlined, size: 18),
                            label: const Text('Install Kokoro voice (recommended)'),
                          ),
                        if (browserMissing)
                          FilledButton.tonalIcon(
                            onPressed: _busy ? null : () => _install('browser'),
                            icon: const Icon(Icons.open_in_browser, size: 18),
                            label: const Text('Install renderer browser'),
                          ),
                      ]),
                    ),
                    const SizedBox(height: 12),
                  ],
                  _dataFolderCard(t),
                  const SizedBox(height: 12),
                  for (final it in primary) ...[
                    _resourceCard(t, it),
                    const SizedBox(height: 12),
                  ],
                  if (toolsItems.isNotEmpty)
                    Theme(
                      data: t.copyWith(dividerColor: Colors.transparent),
                      child: ExpansionTile(
                        tilePadding: EdgeInsets.zero,
                        title: const Text('Licences & built-in tools'),
                        subtitle: const Text('Open-source runtimes bundled with Shark Shorts Studio.'),
                        children: [
                          for (final it in toolsItems) ...[
                            _resourceCard(t, it),
                            const SizedBox(height: 12),
                          ],
                        ],
                      ),
                    ),
                ]),
              ),
            ]),
    );
  }

  Widget _dataFolderCard(ThemeData t) {
    final tk = AbyssalTokens.of(context);
    final dir = '${data!['dataDir'] ?? ''}';
    final used = data!['dataSizeMB'] ?? 0;
    final free = data!['freeGB'];
    return Section(
      title: 'Data folder',
      help: 'Voices, models and caches live here. Verified downloads are reused and never fetched twice.',
      trailing: Pill('$used MB', color: tk.seafoam, icon: Icons.storage_outlined),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (free != null) ...[
          Pill('$free GB free on disk', color: tk.ok, icon: Icons.sd_storage_outlined),
          const SizedBox(height: 10),
        ],
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: tk.border),
          ),
          child: Row(
            children: [
              Expanded(child: SelectableText(dir, style: TextStyle(fontFamily: 'monospace', fontSize: 13, color: tk.fin))),
              IconButton(
                tooltip: 'Copy path',
                icon: const Icon(Icons.copy, size: 18),
                onPressed: () => copyText(context, dir, 'Copied data folder path'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        OutlinedButton.icon(onPressed: _busy ? null : _changeDataDir, icon: const Icon(Icons.drive_file_move_outlined), label: const Text('Change folder')),
      ]),
    );
  }

  Widget _resourceCard(ThemeData t, Json it) {
    final id = '${it['id']}';
    final status = '${it['status']}';
    final commercial = '${it['commercial']}';
    final badge = status == 'installed'
        ? const Pill('Installed', color: Palette.ok, icon: Icons.check)
        : status == 'missing'
            ? const Pill('Not installed', color: Palette.warn)
            : const Pill('Runtime', color: Colors.blueGrey);
    final monetize = commercial == 'yes'
        ? const Pill('Monetize OK', color: Palette.ok, icon: Icons.verified_outlined)
        : const Pill('Check voice licence', color: Palette.warn, icon: Icons.info_outline);

    return Section(
      title: '${it['title']}',
      help: '${it['description']}',
      trailing: badge,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 8, runSpacing: 6, children: [
          Pill('${it['license']}', color: t.colorScheme.secondary),
          monetize,
        ]),
        if (it['detail'] != null) ...[
          const SizedBox(height: 8),
          Text('${it['detail']}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ],
        const SizedBox(height: 12),
        if (id == 'kokoro-model') _kokoroModels(it),
        if (id == 'kokoro-voices') _kokoroPacks(it),
        if (id == 'piper') _piperEngine(it),
        if (id == 'piper-voices') _piperVoices(it),
        if (id == 'browser') _browser(it),
        if (id == 'audio-pack') _packButtons(it, id, 'Download sound pack', 'Remove the downloaded sound effects pack?'),
        if (id == 'tools') _tools(t, it),
      ]),
    );
  }

  Widget _kokoroModels(Json it) {
    final variants = ((it['variants'] as List?) ?? const []).cast<Json>();
    return Column(children: [
      for (final v in variants)
        ListTile(
          dense: true,
          contentPadding: EdgeInsets.zero,
          title: Text('${v['label']} (${v['sizeMB']} MB)'),
          trailing: v['installed'] == true
              ? OutlinedButton(onPressed: _busy ? null : () => _remove('kokoro-model', params: {'variant': v['id']}, confirmText: 'Remove the ${v['label']} Kokoro model?'), child: const Text('Remove'))
              : FilledButton.tonal(onPressed: _busy ? null : () => _install('kokoro-model', params: {'variant': v['id']}), child: const Text('Install')),
        ),
    ]);
  }

  Widget _kokoroPacks(Json it) {
    final packs = ((it['packs'] as List?) ?? const []).cast<Json>();
    final needsModel = it['needsModel'] == true;
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final p in packs)
        if (p['installed'] == true)
          InputChip(
            avatar: const Icon(Icons.check, size: 16, color: Palette.ok),
            label: Text('${p['label']} (${(p['voices'] as List).length})'),
            onDeleted: (p['base'] == true || _busy) ? null : () => _remove('kokoro-voices', params: {'pack': p['id']}),
          )
        else
          ActionChip(
            avatar: const Icon(Icons.download, size: 16),
            label: Text('${p['label']} (${(p['voices'] as List).length})'),
            onPressed: (_busy || needsModel) ? null : () => _install('kokoro-voices', params: {'pack': p['id']}),
          ),
    ]);
  }

  Widget _piperEngine(Json it) {
    final installed = it['status'] == 'installed';
    final available = it['available'] != false;
    final mb = it['sizeMB'];
    return Row(children: [
      if (installed)
        OutlinedButton(onPressed: _busy ? null : () => _remove('piper', confirmText: 'Remove the downloaded Piper engine?'), child: const Text('Remove'))
      else
        FilledButton.tonalIcon(
          onPressed: (_busy || !available) ? null : () => _install('piper'),
          icon: const Icon(Icons.download),
          label: Text(mb != null ? 'Install Piper ($mb MB)' : 'Install Piper'),
        ),
    ]);
  }

  Widget _piperVoices(Json it) {
    final installed = ((it['installed'] as List?) ?? const []).cast<String>();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (installed.isNotEmpty) ...[
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final key in installed)
            InputChip(
              label: Text(key),
              onDeleted: _busy ? null : () => _remove('piper-voices', params: {'key': key}),
            ),
        ]),
        const SizedBox(height: 10),
      ],
      FilledButton.tonalIcon(
        onPressed: _busy ? null : _browsePiper,
        icon: const Icon(Icons.travel_explore),
        label: const Text('Browse & download Piper voices'),
      ),
    ]);
  }

  Widget _browser(Json it) {
    final source = '${it['source'] ?? 'missing'}';
    if (source == 'system') return const Text('Using your system browser — no download needed.');
    if (source == 'downloaded') {
      return OutlinedButton(onPressed: _busy ? null : () => _remove('browser', confirmText: 'Remove the private renderer browser?'), child: const Text('Remove downloaded browser'));
    }
    return FilledButton.tonalIcon(
      onPressed: _busy ? null : () => _install('browser'),
      icon: const Icon(Icons.download),
      label: Text('Download renderer browser (~${it['sizeMB'] ?? 150} MB)'),
    );
  }

  Widget _packButtons(Json it, String id, String dlLabel, String confirm) {
    final installed = it['status'] == 'installed';
    return Wrap(spacing: 8, runSpacing: 8, children: [
      if (installed) ...[
        FilledButton.tonalIcon(
          onPressed: _busy ? null : () => _install(id),
          icon: const Icon(Icons.refresh),
          label: const Text('Update'),
        ),
        OutlinedButton(
          onPressed: _busy ? null : () => _remove(id, confirmText: confirm),
          child: const Text('Remove'),
        ),
      ] else
        FilledButton.tonalIcon(
          onPressed: _busy ? null : () => _install(id),
          icon: const Icon(Icons.download),
          label: Text('$dlLabel (~${it['sizeMB'] ?? 3} MB)'),
        ),
    ]);
  }

  Widget _tools(ThemeData t, Json it) {
    final tools = ((it['tools'] as List?) ?? const []).cast<Json>();
    return Column(children: [
      for (final tool in tools)
        ListTile(
          dense: true,
          contentPadding: EdgeInsets.zero,
          title: Text('${tool['name']}'),
          subtitle: '${tool['detail'] ?? ''}'.isEmpty ? null : Text('${tool['detail']}'),
          trailing: Pill('${tool['source']}', color: tool['source'] == 'missing' ? Palette.warn : Palette.ok),
        ),
    ]);
  }
}

class _JobBanner extends StatelessWidget {
  const _JobBanner({required this.job});
  final Json job;
  @override
  Widget build(BuildContext context) {
    final lines = ((job['log'] as List?) ?? const []).cast<String>();
    final err = job['state'] == 'error' ? '${job['error'] ?? 'Task failed'}' : null;
    return Section(
      title: err != null ? 'Task failed' : 'Working…',
      trailing: Pill(err != null ? 'error' : 'running', color: err != null ? Palette.bad : Colors.blue),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (err == null) ...[
          const LinearProgressIndicator(),
          const SizedBox(height: 8),
        ],
        LogPanel(lines, height: 130, error: err),
      ]),
    );
  }
}

class _PiperCatalogSheet extends StatefulWidget {
  const _PiperCatalogSheet({required this.onInstall});
  final void Function(String key) onInstall;
  @override
  State<_PiperCatalogSheet> createState() => _PiperCatalogSheetState();
}

class _PiperCatalogSheetState extends State<_PiperCatalogSheet> {
  final qCtrl = TextEditingController();
  List<Json>? voices;
  String? error;
  bool loading = true;

  @override
  void initState() {
    super.initState();
    _search();
  }

  Future<void> _search() async {
    setState(() { loading = true; error = null; });
    try {
      final r = await Scope.read(context).api!.piperVoices(query: qCtrl.text);
      if (!mounted) return;
      setState(() { voices = ((r['voices'] as List?) ?? const []).cast<Json>(); loading = false; });
    } on ApiException catch (e) {
      if (mounted) setState(() { error = e.message; loading = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final list = voices ?? const <Json>[];
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * .72,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Piper voice catalog', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('Each voice has its own licence. Check its model card on huggingface.co/rhasspy/piper-voices before monetizing.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            const SizedBox(height: 12),
            Row(children: [
              Expanded(child: TextField(controller: qCtrl, decoration: const InputDecoration(labelText: 'Search language or name', hintText: 'english, spanish, amy…'), onSubmitted: (_) => _search())),
              const SizedBox(width: 8),
              FilledButton.tonal(onPressed: loading ? null : _search, child: const Text('Search')),
            ]),
            const SizedBox(height: 12),
            if (loading) const Expanded(child: Center(child: CircularProgressIndicator()))
            else if (error != null) Expanded(child: Center(child: Text(error!)))
            else Expanded(
              child: ListView.separated(
                itemCount: list.length > 80 ? 80 : list.length,
                separatorBuilder: (_, _) => const Divider(height: 1),
                itemBuilder: (_, i) {
                  final v = list[i];
                  final inst = v['installed'] == true;
                  return ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: Text('${v['name']} · ${v['language']}'),
                    subtitle: Text('${v['key']} · ${v['quality']} · ${v['sizeMB']} MB'),
                    trailing: inst
                        ? const Pill('Installed', color: Palette.ok)
                        : FilledButton.tonal(onPressed: () => widget.onInstall('${v['key']}'), child: const Text('Install')),
                  );
                },
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
