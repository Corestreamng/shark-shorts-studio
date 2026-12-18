import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../theme.dart';
import '../widgets/about_card.dart';
import '../widgets/cli_path_card.dart';
import '../widgets/common.dart';
import '../widgets/video_opener.dart';
import '../widgets/voice_installer.dart';
import 'pace_card.dart';
import 'presenter_picker.dart';
import 'resources_screen.dart';

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, this.initial, this.initialModels});
  final Json? initial;
  final Json? initialModels;
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  Json? st;
  Json? modelCatalog;
  bool loadingModels = false;
  String? error;
  final k = {for (final n in ['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL', 'CLAUDE_CLI_MODEL', 'SCRIPT_MODEL', 'GEMINI_MODEL', 'GEMINI_CLI_MODEL', 'AGY_MODEL', 'ELEVENLABS_API_KEY', 'LLM_COMMAND']) n: TextEditingController()};
  final name = TextEditingController(), handle = TextEditingController(), niche = TextEditingController();
  String llm = 'auto', tts = 'silent', image = 'placeholder', piperModel = '', kokoroVoice = 'af_heart';

  @override
  void initState() {
    super.initState();
    if (widget.initialModels != null) modelCatalog = widget.initialModels;
    if (widget.initial != null) {
      _applyInitial(widget.initial!);
    } else {
      _load();
    }
  }

  void _applyInitial(Json r, {bool keepChoices = false}) {
    final cfg = r['config'] as Json;
    final pv = cfg['providers'] as Json, ch = cfg['channel'] as Json, vo = cfg['voice'] as Json;
    final keys = r['keys'] as Json;
    st = r;
    if (!keepChoices) {
      llm = '${pv['llm']}';
      tts = '${pv['tts']}';
      image = '${pv['image']}';
      piperModel = '${vo['piperModel'] ?? ''}';
      kokoroVoice = '${vo['kokoroVoice'] ?? 'af_heart'}';
      name.text = '${ch['name']}';
      handle.text = '${ch['handle']}';
      niche.text = '${ch['niche']}';
    }
    for (final n in ['OPENAI_BASE_URL', 'OPENAI_MODEL', 'CLAUDE_CLI_MODEL', 'SCRIPT_MODEL', 'GEMINI_MODEL', 'GEMINI_CLI_MODEL', 'AGY_MODEL', 'LLM_COMMAND']) {
      k[n]!.text = '${keys[n] ?? ''}';
    }
  }

  Future<void> _load() async {
    try {
      final r = await Scope.read(context).api!.settings();
      _apply(r);
      _refreshModels();
    } on ApiException catch (e) {
      setState(() => error = e.message);
    }
  }

  Future<void> _refreshModels({String? baseUrl}) async {
    if (!mounted) return;
    setState(() => loadingModels = true);
    try {
      final base = baseUrl ?? (k['OPENAI_BASE_URL']!.text.trim().isNotEmpty ? k['OPENAI_BASE_URL']!.text.trim() : null);
      final r = await Scope.read(context).api!.llmModels(baseUrl: base);
      if (mounted) setState(() => modelCatalog = r);
    } on ApiException {
      // ignore transient or older server without /settings/models
    } finally {
      if (mounted) setState(() => loadingModels = false);
    }
  }

  void _apply(Json r, {bool keepChoices = false}) {
    setState(() {
      _applyInitial(r, keepChoices: keepChoices);
    });
  }

  Future<void> _save(Future<Json> Function(Api) f, String ok, {bool keepChoices = false}) async {
    try {
      final state = Scope.read(context);
      final r = await f(state.api!);
      _apply(r, keepChoices: keepChoices);
      await state.refreshProjects();
      await _refreshModels();
      if (mounted) toast(context, ok);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _saveKeys(List<String> names, {bool keepChoices = true}) {
    final body = <String, String>{};
    for (final n in names) {
      final v = k[n]!.text.trim();
      final isSecret = n.endsWith('_KEY');
      if (isSecret && v.isEmpty) continue; // blank secret = leave as is
      body[n] = v;
    }
    return _save((a) => a.saveKeys(body), 'Saved', keepChoices: keepChoices).whenComplete(() { for (final n in names) { if (n.endsWith('_KEY')) k[n]!.clear(); } });
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: st == null
          ? Center(child: error != null ? Padding(padding: const EdgeInsets.all(24), child: Text(error!)) : const CircularProgressIndicator())
          : ListView(children: [
              Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _health(t),
                const SizedBox(height: 12),
                _resourcesCard(t),
                const SizedBox(height: 12),
                CliPathCard(load: s.api!.cliStatus, add: s.api!.cliInstall, remove: s.api!.cliRemove),
                const SizedBox(height: 12),
                _writer(t),
                const SizedBox(height: 12),
                _voice(t),
                const SizedBox(height: 12),
                if (st!['pace'] is Map) PaceCard(key: ValueKey('${st!['pace']}-$tts-$kokoroVoice-$piperModel'), pace: st!['pace'] as Json, engine: tts, voice: tts == 'kokoro' ? kokoroVoice : (tts == 'piper' && piperModel.isNotEmpty ? piperModel : null), onSaved: _apply),
                if (st!['pace'] is Map) const SizedBox(height: 12),
                if (st!['presenters'] is Map) PresenterSettingsCard(key: ValueKey(st!['presenters'].toString()), view: st!['presenters'] as Json, onSaved: _apply),
                if (st!['presenters'] is Map) const SizedBox(height: 12),
                _images(t),
                const SizedBox(height: 12),
                Section(
                  title: 'Your channel',
                  help: 'Used for the watermark and hashtags.',
                  child: Column(children: [
                    TextField(controller: name, decoration: const InputDecoration(labelText: 'Channel name')),
                    const SizedBox(height: 10),
                    TextField(controller: handle, decoration: const InputDecoration(labelText: 'Handle', hintText: '@yourchannel')),
                    const SizedBox(height: 10),
                    TextField(controller: niche, decoration: const InputDecoration(labelText: 'Niche', hintText: 'productivity, mythology…')),
                    const SizedBox(height: 12),
                    Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: () => _save((a) => a.saveSettings({'channel': {'name': name.text.trim(), 'handle': handle.text.trim(), 'niche': niche.text.trim()}}), 'Saved'), child: const Text('Save'))),
                  ]),
                ),
                const SizedBox(height: 12),
                Section(
                  title: 'Connection',
                  help: s.hasLocalEngine ? 'Built-in studio engine (${s.api!.base})' : s.api!.base,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (s.health?['lan'] is Map) ...[
                      _lanInfo(t, s.health!['lan'] as Json, s.api!.token),
                      const SizedBox(height: 12),
                    ],
                    OutlinedButton.icon(
                      onPressed: () async {
                        await s.disconnect();
                        if (context.mounted) Navigator.of(context).popUntil((r) => r.isFirst);
                      },
                      icon: const Icon(Icons.link_off),
                      label: Text(s.hasLocalEngine ? 'Switch to another server' : 'Disconnect'),
                    ),
                  ]),
                ),
                const SizedBox(height: 12),
                const AboutCard(),
              ])),
            ]),
    );
  }

  Widget _lanInfo(ThemeData t, Json lan, String token) {
    final tk = AbyssalTokens.of(context);
    final urls = ((lan['urls'] as List?) ?? const []).cast<String>();
    final hasWeb = lan['web'] == true;
    final workspace = '${Scope.of(context).health?['workspace'] ?? ''}';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 6, children: [
        Pill('Desktop studio: active', color: tk.ok, icon: Icons.computer),
        Pill(urls.isNotEmpty ? 'Phone server: LAN ready' : 'Phone server: port ${lan['port']}', color: tk.seafoam, icon: Icons.phonelink),
        Pill('CLI: shark-shorts-studio-cli', color: tk.fin, icon: Icons.terminal),
      ]),
      const SizedBox(height: 12),
      Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: tk.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Connect from your phone (same Wi-Fi):', style: t.textTheme.labelLarge?.copyWith(color: tk.seafoam)),
            const SizedBox(height: 6),
            if (urls.isEmpty)
              Text('No Wi-Fi/LAN address detected. Local address: http://127.0.0.1:${lan['port']}', style: t.textTheme.bodySmall)
            else
              for (final u in urls)
                Row(children: [
                  Expanded(child: SelectableText(hasWeb ? '$u/?token=$token' : u, style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
                  IconButton(tooltip: 'Copy address', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(context, u, 'Copied server address')),
                ]),
            Row(children: [
              Expanded(child: SelectableText('Token: $token', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
              IconButton(tooltip: 'Copy token', icon: const Icon(Icons.key, size: 18), onPressed: () => copyText(context, token, 'Copied token')),
            ]),
            const Divider(height: 16),
            Row(children: [
              const Expanded(child: SelectableText('CLI: shark-shorts-studio-cli doctor', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              IconButton(tooltip: 'Copy CLI command', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(context, 'shark-shorts-studio-cli doctor', 'Copied CLI command')),
            ]),
            if (workspace.isNotEmpty)
              SelectableText('Workspace: $workspace', style: t.textTheme.bodySmall?.copyWith(fontFamily: 'monospace')),
          ],
        ),
      ),
    ]);
  }

  Widget _health(ThemeData t) {
    final d = st!['doctor'] as Json;
    final checks = (d['checks'] as List).cast<Json>();
    return Section(
      title: 'Setup check',
      help: d['ready'] == true ? 'Everything needed for real videos is in place.' : 'Fix the items marked below to make real, voiced videos.',
      trailing: Pill(d['ready'] == true ? 'ready' : 'needs setup', color: d['ready'] == true ? Palette.ok : Palette.warn),
      child: Column(children: [
        for (final c in checks)
          ListTile(
            dense: true,
            contentPadding: EdgeInsets.zero,
            leading: Icon(c['ok'] == true ? Icons.check_circle : (c['required'] == true ? Icons.error_outline : Icons.info_outline), color: c['ok'] == true ? Palette.ok : (c['required'] == true ? Palette.warn : t.colorScheme.outline)),
            title: Text('${c['label']}'),
            subtitle: c['ok'] == true || c['hint'] == null ? null : Text('${c['hint']}'),
          ),
      ]),
    );
  }

  Future<void> _openLink(String url) async {
    final opened = await openExternalUrl(url);
    if (!opened && mounted) {
      await copyText(context, url, 'Copied link: $url');
    } else if (mounted) {
      toast(context, 'Opened $url');
    }
  }

  Widget _writer(ThemeData t) {
    final tk = AbyssalTokens.of(context);
    final provs = (st!['llmProviders'] as List).cast<Json>();
    final keys = st!['keys'] as Json;
    final resolved = (st!['doctor'] as Json?)?['resolved'] as Json?;
    final resolvedId = '${resolved?['llm'] ?? 'none'}';
    final effectiveId = llm == 'auto' ? resolvedId : llm;
    final effInfo = provs.cast<Json?>().firstWhere((p) => p!['id'] == effectiveId, orElse: () => null);
    final catProviders = (modelCatalog?['providers'] as Json?) ?? {};
    final catActive = modelCatalog?['active'] as Json?;
    final localSources = ((modelCatalog?['localSources'] as List?) ?? const []).cast<Json>();

    final activeProviderLabel = '${catActive?['label'] ?? effInfo?['label'] ?? resolvedId}';
    final activeModelName = '${catActive?['model'] ?? effInfo?['model'] ?? resolved?['llmModel'] ?? ''}';
    final activeIsDefault = catActive != null ? (catActive['isDefault'] == true) : (effInfo?['isDefault'] != false);
    final activeEnvKey = '${effInfo?['envKey'] ?? _envKeyFor(effectiveId) ?? ''}';

    final effCatalog = catProviders[effectiveId] as Json?;
    final effModels = ((effCatalog?['models'] as List?) ?? const []).cast<Json>();
    final effCurrent = activeEnvKey.isNotEmpty && k[activeEnvKey]!.text.trim().isNotEmpty
        ? k[activeEnvKey]!.text.trim()
        : '${effCatalog?['current'] ?? effInfo?['model'] ?? ''}';

    return Section(
      title: 'Script writer (AI)',
      help: 'Pick your AI provider below to connect its API key, CLI login, or local server and choose a model.',
      trailing: IconButton(
        tooltip: 'Refresh available & local models',
        onPressed: loadingModels ? null : () => _refreshModels(),
        icon: loadingModels
            ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.refresh),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: double.infinity,
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
            borderRadius: BorderRadius.circular(12),
            border: Border.all(color: tk.seafoam.withValues(alpha: resolvedId == 'none' ? .2 : .45)),
          ),
          child: Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Pill(
                resolvedId == 'none' ? 'No AI connected' : 'Using: $activeProviderLabel',
                color: resolvedId == 'none' ? Palette.bad : tk.ok,
                icon: resolvedId == 'none' ? Icons.warning_amber_rounded : Icons.smart_toy_outlined,
              ),
              if (activeModelName.isNotEmpty)
                Pill(
                  activeIsDefault ? '$activeModelName (default)' : activeModelName,
                  color: tk.seafoam,
                  icon: Icons.memory,
                ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          key: ValueKey('use-llm-$llm'),
          initialValue: ['auto', ...provs.map((p) => '${p['id']}')].contains(llm) ? llm : 'auto',
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Use'),
          items: [
            const DropdownMenuItem(value: 'auto', child: Text('Automatic (Claude Code first)', overflow: TextOverflow.ellipsis)),
            for (final p in provs) DropdownMenuItem(value: '${p['id']}', child: Text('${p['label']}${p['available'] == true ? '' : ' — needs setup'}', overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (v) => setState(() => llm = v ?? 'auto'),
        ),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 6, children: [
          for (final p in provs)
            InkWell(
              borderRadius: BorderRadius.circular(99),
              onTap: () => setState(() => llm = '${p['id']}'),
              child: Pill(
                p['available'] == true && '${p['model'] ?? ''}'.isNotEmpty
                    ? '${p['label']} · ${p['model']}'
                    : '${p['label']}',
                color: llm == p['id']
                    ? tk.seafoam
                    : (p['available'] == true ? Palette.ok : t.colorScheme.outline),
                icon: p['available'] == true ? Icons.check : Icons.tune,
              ),
            ),
        ]),
        const SizedBox(height: 12),
        _guidedProviderSetup(
          t: t,
          tk: tk,
          targetId: effectiveId,
          selInfo: effInfo,
          keys: keys,
          catProviders: catProviders,
          effModels: effModels,
          effCurrent: effCurrent,
          activeEnvKey: activeEnvKey,
          localSources: localSources,
        ),
        if (localSources.isNotEmpty && effectiveId != 'openai') ...[
          const SizedBox(height: 12),
          _localSourcesPanel(t, tk, localSources),
        ],
        const SizedBox(height: 4),
        ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: const Text('All AI connections (advanced)'),
          subtitle: const Text('Manage multiple fallback keys for Automatic mode.'),
          children: [
            _secret('Anthropic API key', 'ANTHROPIC_API_KEY', keys),
            _modelFieldWithCatalog(t, 'anthropic', 'SCRIPT_MODEL', 'Anthropic model (optional)', 'claude-sonnet-5-5', catProviders),
            const SizedBox(height: 10),
            _modelFieldWithCatalog(t, 'claude-cli', 'CLAUDE_CLI_MODEL', 'Claude Code CLI model (optional)', 'sonnet, opus…', catProviders),
            const SizedBox(height: 10),
            _secret('Gemini API key (free at aistudio.google.com)', 'GEMINI_API_KEY', keys),
            _modelFieldWithCatalog(t, 'gemini', 'GEMINI_MODEL', 'Gemini model (optional)', 'gemini-flash-latest', catProviders),
            const SizedBox(height: 10),
            _modelFieldWithCatalog(t, 'gemini-cli', 'GEMINI_CLI_MODEL', 'Gemini CLI model (optional)', 'gemini-2.5-flash', catProviders),
            const SizedBox(height: 10),
            _modelFieldWithCatalog(t, 'agy', 'AGY_MODEL', 'Antigravity / Gemini CLI model (optional)', 'gemini-4-hydrogen-high', catProviders),
            const SizedBox(height: 10),
            const Divider(),
            Text('OpenAI or any compatible server (Ollama, LM Studio, OpenRouter…)', style: t.textTheme.labelLarge),
            const SizedBox(height: 8),
            _secret('API key (optional for local servers)', 'OPENAI_API_KEY', keys),
            TextField(controller: k['OPENAI_BASE_URL'], decoration: const InputDecoration(labelText: 'Base URL', hintText: 'http://localhost:11434/v1')),
            const SizedBox(height: 10),
            _modelFieldWithCatalog(t, 'openai', 'OPENAI_MODEL', 'Model', 'llama3.1', catProviders),
            const SizedBox(height: 10),
            TextField(controller: k['LLM_COMMAND'], decoration: const InputDecoration(labelText: 'Or a custom command', hintText: 'ollama run llama3', helperText: 'The prompt goes to stdin, the answer comes from stdout.')),
            const SizedBox(height: 12),
            Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: () => _saveKeys(['ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL', 'CLAUDE_CLI_MODEL', 'SCRIPT_MODEL', 'GEMINI_MODEL', 'GEMINI_CLI_MODEL', 'AGY_MODEL', 'LLM_COMMAND']), child: const Text('Save connections'))),
            const SizedBox(height: 8),
          ],
        ),
      ]),
    );
  }

  Widget _guidedProviderSetup({
    required ThemeData t,
    required AbyssalTokens tk,
    required String targetId,
    required Json? selInfo,
    required Json keys,
    required Json catProviders,
    required List<Json> effModels,
    required String effCurrent,
    required String activeEnvKey,
    required List<Json> localSources,
  }) {
    final available = selInfo?['available'] == true;
    final label = '${selInfo?['label'] ?? (targetId == 'none' ? 'No AI connected' : targetId)}';
    final cat = catProviders[targetId] as Json?;
    final saveKeys = <String>[
      if (targetId == 'gemini') ...['GEMINI_API_KEY', 'GEMINI_MODEL'],
      if (targetId == 'anthropic') ...['ANTHROPIC_API_KEY', 'SCRIPT_MODEL'],
      if (targetId == 'claude-cli') 'CLAUDE_CLI_MODEL',
      if (targetId == 'gemini-cli') 'GEMINI_CLI_MODEL',
      if (targetId == 'agy') 'AGY_MODEL',
      if (targetId == 'openai') ...['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL'],
      if (targetId == 'command') 'LLM_COMMAND',
      if (llm == 'auto' && activeEnvKey.isNotEmpty) activeEnvKey,
    ];

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tk.reef.withValues(alpha: .55),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: available ? tk.seafoam.withValues(alpha: .4) : Palette.warn.withValues(alpha: .55)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  llm == 'auto' ? 'Automatic setup (${targetId == 'none' ? 'tap a provider pill above' : label})' : '$label setup',
                  style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
              ),
              Pill(available ? 'Connected' : 'Needs setup', color: available ? Palette.ok : Palette.warn, icon: available ? Icons.check : Icons.key),
            ],
          ),
          const SizedBox(height: 10),
          if (targetId == 'gemini') ...[
            _secret('Gemini API key', 'GEMINI_API_KEY', keys),
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                OutlinedButton.icon(
                  onPressed: () => _openLink('https://aistudio.google.com/apikey'),
                  icon: const Icon(Icons.open_in_new, size: 16),
                  label: const Text('Get Gemini API key (aistudio.google.com)'),
                ),
              ],
            ),
            const SizedBox(height: 10),
          ] else if (targetId == 'anthropic') ...[
            _secret('Anthropic API key', 'ANTHROPIC_API_KEY', keys),
            OutlinedButton.icon(
              onPressed: () => _openLink('https://console.anthropic.com/settings/keys'),
              icon: const Icon(Icons.open_in_new, size: 16),
              label: const Text('Get Anthropic key (console.anthropic.com)'),
            ),
            const SizedBox(height: 10),
          ] else if (targetId == 'claude-cli') ...[
            _cliLoginCard(
              t: t,
              tk: tk,
              available: available,
              cliName: 'Claude Code CLI',
              installCmd: 'npm install -g @anthropic-ai/claude-code',
              loginCmd: 'claude login',
              portalLabel: 'Open Claude account (claude.ai)',
              portalUrl: 'https://claude.ai',
            ),
            const SizedBox(height: 10),
          ] else if (targetId == 'gemini-cli') ...[
            _cliLoginCard(
              t: t,
              tk: tk,
              available: available,
              cliName: 'Gemini CLI',
              installCmd: 'npm install -g @google/gemini-cli',
              loginCmd: 'gemini',
              portalLabel: 'Gemini CLI & Google login info',
              portalUrl: 'https://github.com/google-gemini/gemini-cli',
            ),
            const SizedBox(height: 10),
          ] else if (targetId == 'agy') ...[
            _cliLoginCard(
              t: t,
              tk: tk,
              available: available,
              cliName: 'Gemini / Antigravity CLI (agy)',
              installCmd: 'agy install',
              loginCmd: 'agy',
              portalLabel: 'Antigravity CLI setup',
              portalUrl: 'https://antigravity.google',
            ),
            const SizedBox(height: 10),
          ] else if (targetId == 'openai') ...[
            TextField(controller: k['OPENAI_BASE_URL'], decoration: const InputDecoration(labelText: 'Base URL', hintText: 'http://127.0.0.1:11434/v1')),
            const SizedBox(height: 10),
            _secret('API key (optional for local Ollama / LM Studio)', 'OPENAI_API_KEY', keys),
            if (localSources.isNotEmpty) ...[
              _localSourcesPanel(t, tk, localSources),
              const SizedBox(height: 10),
            ],
          ] else if (targetId == 'command') ...[
            TextField(controller: k['LLM_COMMAND'], decoration: const InputDecoration(labelText: 'Custom command', hintText: 'ollama run llama3', helperText: 'The prompt goes to stdin, the answer comes from stdout.')),
            const SizedBox(height: 10),
          ],
          if (activeEnvKey.isNotEmpty) ...[
            if (effModels.isNotEmpty || effCurrent.isNotEmpty)
              _dynamicModelDropdown(
                t: t,
                label: 'Model for $label',
                envKey: activeEnvKey,
                current: effCurrent,
                models: effModels,
              )
            else
              TextField(controller: k[activeEnvKey], decoration: InputDecoration(labelText: 'Model for $label', hintText: 'Save key or load models above')),
            if ('${cat?['error'] ?? ''}'.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text('Could not fetch live models: ${cat!['error']}', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn)),
            ],
            const SizedBox(height: 10),
          ],
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                onPressed: () async {
                  final chosenLlm = llm;
                  if (saveKeys.isNotEmpty) {
                    await _saveKeys(saveKeys, keepChoices: true);
                  }
                  await _save((a) => a.saveSettings({'providers': {'llm': chosenLlm}}), 'Saved AI settings & loaded models');
                },
                icon: const Icon(Icons.check, size: 18),
                label: Text(llm == 'auto' ? 'Save choice' : 'Save & use $label'),
              ),
              OutlinedButton.icon(
                onPressed: loadingModels ? null : () => _refreshModels(),
                icon: const Icon(Icons.radar, size: 18),
                label: Text(loadingModels ? 'Loading models…' : 'Load / scan models'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _cliLoginCard({
    required ThemeData t,
    required AbyssalTokens tk,
    required bool available,
    required String cliName,
    required String installCmd,
    required String loginCmd,
    required String portalLabel,
    required String portalUrl,
  }) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: tk.isDark ? const Color(0xFF050C14) : tk.trench,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: tk.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            available
                ? '$cliName is installed on this computer. If script runs report not logged in, sign in with:'
                : '$cliName is not detected in PATH yet. Install and sign in via terminal:',
            style: t.textTheme.bodySmall,
          ),
          const SizedBox(height: 6),
          if (!available)
            Row(children: [
              Expanded(child: SelectableText(installCmd, style: TextStyle(fontFamily: 'monospace', fontSize: 12, color: tk.seafoam))),
              IconButton(tooltip: 'Copy install command', icon: const Icon(Icons.copy, size: 16), onPressed: () => copyText(context, installCmd, 'Copied install command')),
            ]),
          Row(children: [
            Expanded(child: SelectableText(loginCmd, style: TextStyle(fontFamily: 'monospace', fontSize: 12, color: tk.seafoam))),
            IconButton(tooltip: 'Copy login command', icon: const Icon(Icons.copy, size: 16), onPressed: () => copyText(context, loginCmd, 'Copied login command')),
          ]),
          const SizedBox(height: 4),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              OutlinedButton.icon(
                onPressed: () => _openLink(portalUrl),
                icon: const Icon(Icons.open_in_new, size: 16),
                label: Text(portalLabel),
              ),
              TextButton.icon(
                onPressed: _load,
                icon: const Icon(Icons.refresh, size: 16),
                label: const Text('Re-check CLI'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _localSourcesPanel(ThemeData t, AbyssalTokens tk, List<Json> localSources) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tk.isDark ? const Color(0xFF050C14) : tk.trench,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tk.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Detected local AI sources', style: t.textTheme.labelLarge?.copyWith(color: tk.seafoam)),
          const SizedBox(height: 6),
          for (final src in localSources) ...[
            Text('${src['label']} · ${src['baseUrl']}', style: t.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final m in ((src['models'] as List?) ?? const []).cast<Json>())
                ActionChip(
                  avatar: const Icon(Icons.memory, size: 15),
                  label: Text('${m['id']}'),
                  onPressed: () => _useLocalSource('${src['baseUrl']}', '${m['id']}'),
                ),
            ]),
            const SizedBox(height: 6),
          ],
        ],
      ),
    );
  }

  String? _envKeyFor(String id) => switch (id) {
        'claude-cli' => 'CLAUDE_CLI_MODEL',
        'anthropic' => 'SCRIPT_MODEL',
        'gemini' => 'GEMINI_MODEL',
        'gemini-cli' => 'GEMINI_CLI_MODEL',
        'agy' => 'AGY_MODEL',
        'openai' => 'OPENAI_MODEL',
        _ => null,
      };

  Future<void> _useLocalSource(String baseUrl, String model) async {
    setState(() {
      k['OPENAI_BASE_URL']!.text = baseUrl;
      k['OPENAI_MODEL']!.text = model;
      llm = 'openai';
    });
    await _saveKeys(['OPENAI_BASE_URL', 'OPENAI_MODEL']);
    await _save((a) => a.saveSettings({'providers': {'llm': 'openai'}}), 'Using local $model');
  }

  Widget _dynamicModelDropdown({
    required ThemeData t,
    required String label,
    required String envKey,
    required String current,
    required List<Json> models,
  }) {
    final ids = <String>{for (final m in models) '${m['id']}'};
    if (current.isNotEmpty) ids.add(current);
    final items = [
      for (final id in ids)
        () {
          final match = models.cast<Json?>().firstWhere((m) => m!['id'] == id, orElse: () => null);
          final sub = match?['label'] as String?;
          return DropdownMenuItem<String>(
            value: id,
            child: Text(sub != null && sub != id ? '$id — $sub' : id, overflow: TextOverflow.ellipsis),
          );
        }(),
    ];
    return DropdownButtonFormField<String>(
      key: ValueKey('$envKey-$current-${ids.length}'),
      initialValue: ids.contains(current) ? current : (ids.isNotEmpty ? ids.first : null),
      isExpanded: true,
      decoration: InputDecoration(labelText: label),
      items: items,
      onChanged: (v) {
        if (v == null) return;
        setState(() => k[envKey]!.text = v == 'default' ? '' : v);
      },
    );
  }

  Widget _modelFieldWithCatalog(ThemeData t, String providerId, String envKey, String label, String hint, Json catProviders) {
    final cat = catProviders[providerId] as Json?;
    final models = ((cat?['models'] as List?) ?? const []).cast<Json>();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(controller: k[envKey], decoration: InputDecoration(labelText: label, hintText: hint)),
        if (models.isNotEmpty) ...[
          const SizedBox(height: 6),
          Wrap(
            spacing: 6,
            runSpacing: 4,
            children: [
              for (final m in models.take(12))
                ActionChip(
                  label: Text('${m['id']}', style: const TextStyle(fontSize: 12)),
                  onPressed: () => setState(() => k[envKey]!.text = '${m['id']}' == 'default' ? '' : '${m['id']}'),
                ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _secret(String label, String key, Json keys) {
    final set = keys[key] == true;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextField(controller: k[key], obscureText: true, decoration: InputDecoration(labelText: label, helperText: set ? 'Saved ✓ — type to replace, or leave blank to keep' : null, suffixIcon: set ? IconButton(tooltip: 'Remove saved key', icon: const Icon(Icons.delete_outline), onPressed: () => _save((a) => a.saveKeys({key: ''}), 'Removed')) : null)),
    );
  }

  Widget _voice(ThemeData t) {
    final voices = (st!['piperVoices'] as List).cast<Json>();
    final keys = st!['keys'] as Json;
    return Section(
      title: 'Voice',
      help: 'Kokoro is free, natural and runs on your computer. ElevenLabs is the most expressive and costs money.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        DropdownButtonFormField<String>(
          initialValue: const ['silent', 'kokoro', 'piper', 'espeak', 'elevenlabs'].contains(tts) ? tts : 'silent',
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Voice engine'),
          items: const [
            DropdownMenuItem(value: 'kokoro', child: Text('Kokoro — free, natural (recommended)', overflow: TextOverflow.ellipsis)),
            DropdownMenuItem(value: 'piper', child: Text('Piper — free, lightest', overflow: TextOverflow.ellipsis)),
            DropdownMenuItem(value: 'elevenlabs', child: Text('ElevenLabs — paid, best quality', overflow: TextOverflow.ellipsis)),
            DropdownMenuItem(value: 'espeak', child: Text('eSpeak — free, robotic', overflow: TextOverflow.ellipsis)),
            DropdownMenuItem(value: 'silent', child: Text('No voice (drafts only)', overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (v) => setState(() => tts = v ?? 'silent'),
        ),
        if (tts == 'piper') ...[
          const SizedBox(height: 10),
          if (voices.isEmpty) Text('No Piper voice found. Kokoro (npm run setup) sounds better; see the README for Piper.', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn))
          else DropdownButtonFormField<String>(
            initialValue: voices.any((v) => v['path'] == piperModel) ? piperModel : null,
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Piper voice'),
            items: [for (final v in voices) DropdownMenuItem(value: '${v['path']}', child: Text('${v['name']}', overflow: TextOverflow.ellipsis))],
            onChanged: (v) => setState(() => piperModel = v ?? ''),
          ),
        ],
        if (tts == 'kokoro') ...[
          const SizedBox(height: 10),
          if (st!['kokoro']?['installed'] != true) VoiceInstaller(onDone: _load)
          else KokoroVoicePicker(
            voices: ((st!['kokoro']['voices'] as List?) ?? const []).cast<String>(),
            value: kokoroVoice,
            pace: st!['pace']?['current'] as Json?,
            engine: tts,
            onChanged: (v) => setState(() => kokoroVoice = v),
          ),
        ],
        if (tts == 'elevenlabs') ...[const SizedBox(height: 10), _secret('ElevenLabs API key', 'ELEVENLABS_API_KEY', keys)],
        const SizedBox(height: 10),
        Align(alignment: Alignment.centerRight, child: FilledButton(
          onPressed: () async {
            if (tts == 'elevenlabs') await _saveKeys(['ELEVENLABS_API_KEY']);
            await _save((a) => a.saveSettings({'providers': {'tts': tts}, 'voice': {if (piperModel.isNotEmpty) 'piperModel': piperModel, if (tts == 'kokoro') 'kokoroVoice': kokoroVoice}}), 'Voice saved');
          },
          child: const Text('Save voice'),
        )),
        const SizedBox(height: 12),
        if (tts == 'piper' && voices.isEmpty)
          OutlinedButton.icon(onPressed: _openResources, icon: const Icon(Icons.extension_outlined), label: const Text('Download Piper in Resources & models')),
      ]),
    );
  }

  Future<void> _openResources() async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen()));
    if (mounted) _load();
  }

  Widget _resourcesCard(ThemeData t) {
    return Section(
      title: 'Resources & models',
      help: 'Install or remove voice models, extra languages, Piper voices, the renderer browser, or move your data folder.',
      child: FilledButton.tonalIcon(
        onPressed: _openResources,
        icon: const Icon(Icons.storage_outlined),
        label: const Text('Manage resources & models'),
      ),
    );
  }

  Widget _images(ThemeData t) {
    final keys = st!['keys'] as Json;
    return Section(
      title: 'Pictures',
      help: 'Placeholder art is free and fine for drafts. Upload your own per scene, or connect an image generator.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        DropdownButtonFormField<String>(
          initialValue: const ['placeholder', 'openai'].contains(image) ? image : 'placeholder',
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Image source'),
          items: const [
            DropdownMenuItem(value: 'placeholder', child: Text('Placeholder art / my uploads', overflow: TextOverflow.ellipsis)),
            DropdownMenuItem(value: 'openai', child: Text('OpenAI image generation (paid)', overflow: TextOverflow.ellipsis)),
          ],
          onChanged: (v) => setState(() => image = v ?? 'placeholder'),
        ),
        if (image == 'openai') ...[const SizedBox(height: 10), _secret('OpenAI API key', 'OPENAI_API_KEY', keys)],
        const SizedBox(height: 10),
        Align(alignment: Alignment.centerRight, child: FilledButton(
          onPressed: () async {
            if (image == 'openai') await _saveKeys(['OPENAI_API_KEY']);
            await _save((a) => a.saveSettings({'providers': {'image': image}}), 'Saved');
          },
          child: const Text('Save'),
        )),
      ]),
    );
  }
}
