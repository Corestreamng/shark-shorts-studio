import 'dart:convert';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../state.dart';
import '../../widgets/common.dart';
import '../project_screen.dart';
import '../sheets.dart';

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
  Json? server;
  bool saving = false;

  TextEditingController ctl(String k, String v) => c.putIfAbsent(k, () => TextEditingController(text: v)..addListener(() => setState(() {})));

  /// Rebuild controllers from the server copy (only when there are no unsaved edits).
  void _load(Json script) {
    for (final x in c.values) { x.dispose(); }
    c.clear();
    motion.clear();
    server = jsonDecode(jsonEncode(script)) as Json;
    sig = jsonEncode(script);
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
    for (final sc in (d['scenes'] as List).cast<Json>()) {
      final id = sc['id'];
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
    await showSheet(context, (_) => ReviseSheet(scenes: scenes, initial: initial, allowGlobal: allowGlobal, title: title ?? 'Edit with AI'));
  }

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
          NextUp(go: widget.go),
          const SizedBox(height: 14),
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
      const SizedBox(height: 14),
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
      for (final sc in scenes) ...[
        _SceneCard(
          sc: sc, c: c, motion: motion, node: node,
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
          if (ok == true) s.run('script');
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
    final llm = (((s.health?['doctor'] as Json?)?['resolved'] as Json?)?['llm']) ?? 'none';
    return Section(
      title: 'Topic',
      help: 'The writer follows the proven structure for this format: strong hook, one idea per scene, a loopable ending.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(topic, style: t.textTheme.titleMedium),
        const SizedBox(height: 14),
        if (s.busy) ...[const Text('Writing…'), const SizedBox(height: 10), LogPanel(((s.job?['log'] as List?) ?? []).cast<String>())]
        else FilledButton.icon(onPressed: () => s.run('script'), icon: const Icon(Icons.auto_awesome), label: const Text('Write my script')),
        const SizedBox(height: 10),
        Text(llm == 'none' ? 'No AI connected yet — open Settings to connect Claude Code, Gemini or an API key.' : 'Writer: $llm', style: t.textTheme.bodySmall?.copyWith(color: llm == 'none' ? Palette.bad : t.colorScheme.onSurfaceVariant)),
      ]),
    );
  }
}

class _SceneCard extends StatelessWidget {
  const _SceneCard({required this.sc, required this.c, required this.motion, required this.node, required this.onMotion, required this.onAi});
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
