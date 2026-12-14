import 'dart:convert';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../state.dart';
import '../../widgets/common.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../../widgets/storyboard_card.dart';
import '../sheets.dart';
import 'review_card.dart';
import '../style_picker.dart';

const motions = ['push-in', 'pull-out', 'pan-left', 'pan-right', 'rise', 'static'];

class ScriptStep extends StatefulWidget {
  const ScriptStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  State<ScriptStep> createState() => _ScriptStepState();
}

class _ScriptStepState extends State<ScriptStep> {
  final Map<String, TextEditingController> c = {};
  final Map<String, String> motion = {};
  String sig = '';
  final List<String> lockIds = [];
  final Map<String, Set<String>> uses = {};
  Json? server;
  bool saving = false;

  TextEditingController ctl(String k, String v) => c.putIfAbsent(k, () => TextEditingController(text: v)..addListener(() => setState(() {})));

  /// Rebuild controllers from the server copy (only when there are no unsaved edits).
  void _load(Json script) {
    for (final x in c.values) { x.dispose(); }
    c.clear();
    motion.clear();
    lockIds.clear();
    uses.clear();
    server = jsonDecode(jsonEncode(script)) as Json;
    sig = jsonEncode(script);
    final locks = ((script['locks'] as List?) ?? []).cast<Json>();
    for (final l in locks) {
      lockIds.add('${l['id']}');
      ctl('lock.${l['id']}.label', '${l['label']}');
      ctl('lock.${l['id']}.phrase', '${l['phrase']}');
    }
    // Normalise `uses` to lock order so reordering by the model never looks like an edit.
    for (final sc in (server!['scenes'] as List).cast<Json>()) {
      final u = (((sc['visual'] as Json)['uses'] as List?) ?? []).map((e) => '$e').toSet();
      uses['${sc['id']}'] = u;
      final ordered = lockIds.where(u.contains).toList();
      if (ordered.isEmpty) { (sc['visual'] as Json).remove('uses'); } else { (sc['visual'] as Json)['uses'] = ordered; }
    }
    ctl('title', '${script['title']}');
    ctl('hook', '${script['hook']}');
    ctl('cta', '${script['cta']}');
    for (final sc in (script['scenes'] as List).cast<Json>()) {
      final id = sc['id'];
      ctl('$id.narration', '${sc['narration']}');
      ctl('$id.onScreen', '${sc['onScreen'] ?? ''}');
      ctl('$id.prompt', '${(sc['visual'] as Json)['prompt']}');
      motion['$id'] = '${(sc['visual'] as Json)['motion'] ?? 'push-in'}';
    }
  }

  Json _draft() {
    final d = jsonDecode(jsonEncode(server)) as Json;
    d['title'] = c['title']!.text.trim();
    d['hook'] = c['hook']!.text.trim();
    d['cta'] = c['cta']!.text.trim();
    if (lockIds.isEmpty) {
      d.remove('locks');
    } else {
      d['locks'] = [for (final id in lockIds) {'id': id, 'label': c['lock.$id.label']!.text.trim(), 'phrase': c['lock.$id.phrase']!.text.trim()}];
    }
    for (final sc in (d['scenes'] as List).cast<Json>()) {
      final id = sc['id'];
      final used = lockIds.where((l) => uses['$id']?.contains(l) ?? false).toList();
      if (used.isEmpty) { (sc['visual'] as Json).remove('uses'); } else { (sc['visual'] as Json)['uses'] = used; }
      sc['narration'] = c['$id.narration']!.text.trim();
      final os = c['$id.onScreen']!.text.trim();
      if (os.isEmpty) { sc.remove('onScreen'); } else { sc['onScreen'] = os; }
      (sc['visual'] as Json)['prompt'] = c['$id.prompt']!.text.trim();
      (sc['visual'] as Json)['motion'] = motion['$id'];
    }
    return d;
  }

  bool get dirty => server != null && jsonEncode(_stripNulls(_draft())) != jsonEncode(_stripNulls(server!));
  dynamic _stripNulls(dynamic v) => v is Map ? {for (final e in v.entries.where((e) => e.value != null)) e.key: _stripNulls(e.value)} : v is List ? v.map(_stripNulls).toList() : v;

  Future<bool> save({String reason = 'edited in app'}) async {
    final s = Scope.read(context);
    setState(() => saving = true);
    try {
      final r = await s.api!.saveScript(s.slug!, _draft(), reason);
      await s.reload();
      final n = (((r['plan'] as Json)['stale']) as List).length;
      if (mounted) toast(context, n == 0 ? 'Saved' : 'Saved · $n step${n == 1 ? '' : 's'} will rebuild');
      return true;
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
      return false;
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> aiEdit({List<String> scenes = const [], String initial = '', bool allowGlobal = false, String? title}) async {
    if (dirty && !await save()) return;
    if (!mounted) return;
    // ignore: use_build_context_synchronously
    await showSheet(context, (_) => ReviseSheet(scenes: scenes, initial: initial, allowGlobal: allowGlobal, title: title ?? 'Edit with AI'));
  }

  void addLock() {
    var n = lockIds.length + 1;
    while (lockIds.contains('lock$n')) { n++; }
    final id = 'lock$n';
    setState(() {
      lockIds.add(id);
      ctl('lock.$id.label', 'New character');
      ctl('lock.$id.phrase', '');
    });
  }

  void removeLock(String id) => setState(() {
        lockIds.remove(id);
        c.remove('lock.$id.label')?.dispose();
        c.remove('lock.$id.phrase')?.dispose();
        for (final u in uses.values) { u.remove(id); }
      });

  Json? node(String id) => Scope.read(context).nodes.cast<Json?>().firstWhere((n) => n!['id'] == id, orElse: () => null);

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final script = p['script'] as Json?;
    if (script != null && jsonEncode(script) != sig && (server == null || !dirty)) {
      WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) setState(() => _load(script)); });
    }
    return Stack(children: [
      ListView(padding: const EdgeInsets.only(bottom: 120), children: [
        Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          StepGuide(step: StepId.script, go: widget.go, checklist: script == null),
          const SizedBox(height: 10),
          if (script != null && p['checklist']?['estimate'] is Map) ...[
            StoryboardCard(scenes: (script['scenes'] as List).cast<Json>(), estimate: p['checklist']['estimate'] as Json),
            const SizedBox(height: 4),
            StepChecklist(step: StepId.script, go: widget.go),
            const SizedBox(height: 10),
          ],
          if (script == null) _Write(topic: '${(p['brief'] as Json)['topic']}') else ..._editor(context, script, s),
        ])),
      ]),
      if (dirty) Positioned(left: 0, right: 0, bottom: 0, child: _SaveBar(saving: saving, onSave: save, onDiscard: () => setState(() => _load(server!)))),
    ]);
  }

  List<Widget> _editor(BuildContext context, Json script, AppState s) {
    final t = Theme.of(context);
    final scenes = (server?['scenes'] as List?)?.cast<Json>() ?? const [];
    if (server == null) return const [Center(child: CircularProgressIndicator())];
    final hist = ((s.project!['history'] as List?) ?? []).length;
    return [
      Row(children: [
        Expanded(child: FilledButton.tonalIcon(onPressed: () => aiEdit(allowGlobal: true), icon: const Icon(Icons.auto_fix_high), label: const Text('Edit with AI'))),
        const SizedBox(width: 8),
        OutlinedButton.icon(onPressed: () => showSheet(context, (_) => const HistorySheet()), icon: const Icon(Icons.history), label: Text(hist > 1 ? 'History ($hist)' : 'History')),
      ]),
      const SizedBox(height: 12),
      const Align(alignment: Alignment.centerLeft, child: StyleChip()),
      const SizedBox(height: 12),
      ReviewCard(onFix: (scenes, instruction, allowGlobal, title) => aiEdit(scenes: scenes, initial: instruction, allowGlobal: allowGlobal, title: title)),
      const PolishCard(),
      if (s.variants.isNotEmpty) ...[const SizedBox(height: 12), const VersionsCard()],
      const SizedBox(height: 12),
      Section(
        title: 'Hook & title',
        help: 'The first 3 seconds decide whether people stay. State the payoff or a surprise — never "hey guys".',
        trailing: Pill('${_words(c['hook']!.text)} words', color: _words(c['hook']!.text) <= 10 ? Palette.ok : Palette.warn),
        child: Column(children: [
          TextField(controller: c['hook'], maxLines: null, decoration: const InputDecoration(labelText: 'Hook (spoken first)')),
          const SizedBox(height: 12),
          TextField(controller: c['title'], decoration: const InputDecoration(labelText: 'Video title')),
        ]),
      ),
      const SizedBox(height: 12),
      _LocksSection(
        ids: lockIds, c: c,
        needed: (server?['format'] ?? '') != 'howto',
        onAdd: addLock, onRemove: removeLock,
      ),
      const SizedBox(height: 12),
      for (final sc in scenes) ...[
        _SceneCard(
          sc: sc, c: c, motion: motion, node: node, lockIds: lockIds, uses: uses['${sc['id']}'] ?? <String>{},
          onToggleLock: (l, on) => setState(() { final u = uses.putIfAbsent('${sc['id']}', () => <String>{}); on ? u.add(l) : u.remove(l); }),
          onMotion: (v) => setState(() => motion['${sc['id']}'] = v),
          onAi: () => aiEdit(scenes: ['${sc['id']}'], title: 'Edit scene ${sc['id']}'),
        ),
        const SizedBox(height: 12),
      ],
      Section(
        title: 'Ending',
        help: 'End with one question, or a line that loops back to the hook. Avoid "like and subscribe".',
        child: TextField(controller: c['cta'], maxLines: null, decoration: const InputDecoration(labelText: 'Call to action')),
      ),
      const SizedBox(height: 12),
      Center(child: TextButton.icon(
        onPressed: () async {
          final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
            title: const Text('Write a new script?'),
            content: const Text('The AI writes a fresh script for this topic. Your current script stays in History.'),
            actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Rewrite'))],
          ));
          if (ok == true && context.mounted) runStage(context, 'script');
        },
        icon: const Icon(Icons.refresh), label: const Text('Rewrite whole script'),
      )),
      Text('', style: t.textTheme.bodySmall),
    ];
  }

  int _words(String x) => x.trim().isEmpty ? 0 : x.trim().split(RegExp(r'\s+')).length;
}

class _Write extends StatelessWidget {
  const _Write({required this.topic});
  final String topic;
  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final resolved = (s.health?['doctor'] as Json?)?['resolved'] as Json?;
    final llm = '${resolved?['llm'] ?? 'none'}';
    final llmModel = '${resolved?['llmModel'] ?? ''}';
    final job = s.job;
    final jobLog = ((job?['log'] as List?) ?? []).cast<String>();
    final jobErr = job?['state'] == 'error' ? '${job?['error'] ?? 'Script creation failed'}' : null;
    final showLogs = s.busy || jobErr != null || (job?['stage'] == 'script' && jobLog.isNotEmpty);

    return Section(
      title: 'Topic',
      help: 'The writer follows the proven structure for this format: strong hook, one idea per scene, a loopable ending.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(topic, style: t.textTheme.titleMedium),
        const SizedBox(height: 14),
        if (s.busy) ...[
          const Text('Writing…'),
          const SizedBox(height: 10),
        ] else ...[
          FilledButton.icon(
            onPressed: () => runStage(context, 'script'),
            icon: const Icon(Icons.auto_awesome),
            label: Text(jobErr != null ? 'Try writing script again' : 'Write my script'),
          ),
          if (showLogs) const SizedBox(height: 12),
        ],
        if (showLogs) LogPanel(jobLog, error: jobErr, title: jobErr != null ? 'Script creation failed' : 'Script writer logs'),
        const SizedBox(height: 10),
        Text(
          llm == 'none'
              ? 'No AI connected yet — open Settings to connect Claude Code, Gemini or an API key.'
              : (llmModel.isNotEmpty ? 'Writer: $llm · $llmModel' : 'Writer: $llm'),
          style: t.textTheme.bodySmall?.copyWith(color: llm == 'none' ? Palette.bad : t.colorScheme.onSurfaceVariant),
        ),
      ]),
    );
  }
}

class _SceneCard extends StatelessWidget {
  const _SceneCard({required this.sc, required this.c, required this.motion, required this.node, required this.onMotion, required this.onAi, required this.lockIds, required this.uses, required this.onToggleLock});
  final List<String> lockIds;
  final Set<String> uses;
  final void Function(String, bool) onToggleLock;
  final Json sc;
  final Map<String, TextEditingController> c;
  final Map<String, String> motion;
  final Json? Function(String) node;
  final void Function(String) onMotion;
  final VoidCallback onAi;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final id = '${sc['id']}';
    final words = c['$id.narration']!.text.trim().isEmpty ? 0 : c['$id.narration']!.text.trim().split(RegExp(r'\s+')).length;
    final voice = node('voice:$id');
    final needs = voice != null && (voice['status'] == 'stale' || voice['status'] == 'missing');
    return Section(
      title: 'Scene $id',
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        if (needs) Tooltip(message: ((voice['reasons'] as List?)?.join(' ')) ?? '', child: const Pill('voice to update', color: Palette.warn, icon: Icons.sync_problem)),
        IconButton(tooltip: 'Edit this scene with AI', onPressed: onAi, icon: const Icon(Icons.auto_fix_high)),
      ]),
      child: Column(children: [
        TextField(
          controller: c['$id.narration'],
          maxLines: null,
          minLines: 2,
          decoration: InputDecoration(labelText: 'Narration', helperText: '$words words · ~${(words / 2.7).toStringAsFixed(1)}s spoken', helperStyle: TextStyle(color: words > 26 ? Palette.warn : null)),
        ),
        const SizedBox(height: 12),
        TextField(controller: c['$id.onScreen'], decoration: const InputDecoration(labelText: 'Big on-screen text (optional)')),
        const SizedBox(height: 12),
        TextField(controller: c['$id.prompt'], maxLines: null, decoration: const InputDecoration(labelText: 'Picture — what the viewer sees')),
        const SizedBox(height: 12),
        if (lockIds.isNotEmpty) ...[
          Align(alignment: Alignment.centerLeft, child: Text('Who/what is in this picture', style: t.textTheme.labelMedium?.copyWith(color: t.colorScheme.onSurfaceVariant))),
          const SizedBox(height: 4),
          Align(alignment: Alignment.centerLeft, child: Wrap(spacing: 8, runSpacing: 4, children: [
            for (final l in lockIds) FilterChip(label: Text(c['lock.$l.label']?.text ?? l), selected: uses.contains(l), onSelected: (v) => onToggleLock(l, v)),
          ])),
          const SizedBox(height: 12),
        ],
        DropdownButtonFormField<String>(
          initialValue: motions.contains(motion[id]) ? motion[id] : 'push-in',
          decoration: const InputDecoration(labelText: 'Camera motion'),
          items: [for (final m in motions) DropdownMenuItem(value: m, child: Text(m))],
          onChanged: (v) => v == null ? null : onMotion(v),
        ),
        Align(alignment: Alignment.centerLeft, child: Padding(padding: const EdgeInsets.only(top: 6), child: Text('Change anything here and only this scene is re-voiced.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)))),
      ]),
    );
  }
}

class _SaveBar extends StatelessWidget {
  const _SaveBar({required this.saving, required this.onSave, required this.onDiscard});
  final bool saving;
  final Future<bool> Function({String reason}) onSave;
  final VoidCallback onDiscard;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Material(
      elevation: 8,
      color: cs.surfaceContainerHigh,
      child: SafeArea(top: false, child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(children: [
          const Icon(Icons.edit, size: 18),
          const SizedBox(width: 8),
          const Expanded(child: Text('Unsaved edits', style: TextStyle(fontWeight: FontWeight.w600))),
          TextButton(onPressed: saving ? null : onDiscard, child: const Text('Discard')),
          const SizedBox(width: 6),
          FilledButton(onPressed: saving ? null : () => onSave(), child: saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Save')),
        ]),
      )),
    );
  }
}

class _LocksSection extends StatelessWidget {
  const _LocksSection({required this.ids, required this.c, required this.needed, required this.onAdd, required this.onRemove});
  final List<String> ids;
  final Map<String, TextEditingController> c;
  final bool needed;
  final VoidCallback onAdd;
  final void Function(String) onRemove;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Section(
      title: 'Keep the look consistent',
      help: 'Describe each recurring character, creature or place once. The exact words are pasted into every picture that shows it, so it never changes between scenes.',
      trailing: ids.isEmpty && needed ? const Pill('recommended', color: Palette.warn) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final id in ids) ...[
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(border: Border.all(color: t.colorScheme.outlineVariant), borderRadius: BorderRadius.circular(14)),
            child: Column(children: [
              Row(children: [
                Expanded(child: TextField(controller: c['lock.$id.label'], decoration: const InputDecoration(labelText: 'Name'))),
                IconButton(tooltip: 'Remove', onPressed: () => onRemove(id), icon: const Icon(Icons.delete_outline)),
              ]),
              const SizedBox(height: 10),
              TextField(controller: c['lock.$id.phrase'], maxLines: null, decoration: const InputDecoration(labelText: 'Exact look', hintText: 'a tall traveler in a patched indigo cloak, small glowing paper lantern')),
            ]),
          ),
          const SizedBox(height: 10),
        ],
        OutlinedButton.icon(onPressed: onAdd, icon: const Icon(Icons.add), label: const Text('Add character / place')),
        if (ids.isEmpty && needed) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Tip: ask “Edit with AI” to “add continuity locks for every recurring character”.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
      ]),
    );
  }
}
