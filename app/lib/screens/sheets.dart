import 'dart:convert';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';

/// Changes to one field of one scene can be taken or left. Adding, removing or reordering things goes together.
const _separable = {'title', 'hook', 'cta', 'styleBible', 'narration', 'lines', 'onScreen', 'visual.prompt', 'visual.uses', 'visual.motion'};

/// A scene's spoken lines and its narration are one change.
String changeKey(Json c) => '${c['scene'] ?? ''}/${c['field'] == 'lines' ? 'narration' : c['field']}';

/// [current] with every change from [proposal] except the ones in [skipped].
Json takeChanges(Json current, Json proposal, List<Json> changes, Set<String> skipped) {
  if (skipped.isEmpty) return proposal;
  final out = jsonDecode(jsonEncode(current)) as Json;
  void copy(Map from, Map to, String key) => from[key] == null ? to.remove(key) : to[key] = from[key];
  Json scene(Json script, Object? id) => (script['scenes'] as List).cast<Json>().firstWhere((x) => x['id'] == id);
  for (final c in changes) {
    if (skipped.contains(changeKey(c))) continue;
    final f = '${c['field']}';
    if (c['scene'] == null) {
      copy(proposal, out, f);
    } else if (f == 'narration' || f == 'lines') {
      copy(scene(proposal, c['scene']), scene(out, c['scene']), 'narration');
      copy(scene(proposal, c['scene']), scene(out, c['scene']), 'lines');
    } else if (f == 'onScreen') {
      copy(scene(proposal, c['scene']), scene(out, c['scene']), f);
    } else {
      copy(scene(proposal, c['scene'])['visual'] as Json, scene(out, c['scene'])['visual'] as Json, f.substring('visual.'.length));
    }
  }
  return out;
}

String fieldLabel(Json c, [dynamic script]) {
  final f = c['field'] as String;
  final scene = c['scene'] == null ? null : sceneNo(script, c['scene']);
  final name = switch (f) {
    'narration' => 'Narration',
    'onScreen' => 'On-screen text',
    'visual.prompt' => 'Picture idea',
    'visual.motion' => 'Camera motion',
    'hook' => 'Hook',
    'cta' => 'Call to action',
    'title' => 'Title',
    'styleBible' => 'Style guide',
    _ => f,
  };
  return scene != null ? '$name · scene $scene' : name;
}

/// Ask the AI for an edit, review a before/after diff, then apply or discard. Nothing is saved until Apply.
class ReviseSheet extends StatefulWidget {
  const ReviseSheet({super.key, this.scenes = const [], this.initial = '', this.title = 'Edit with AI', this.allowGlobal = false});
  final bool allowGlobal;
  final List<String> scenes;
  final String initial;
  final String title;
  @override
  State<ReviseSheet> createState() => _ReviseSheetState();
}

class _ReviseSheetState extends State<ReviseSheet> {
  late final ctl = TextEditingController(text: widget.initial);
  bool busy = false;
  Json? result;
  String? error;
  final Set<String> skipped = {};

  static const quick = ['Make it punchier', 'Shorter', 'Simpler words', 'Stronger hook', 'More concrete details'];

  Future<void> ask() async {
    final s = Scope.read(context);
    if (ctl.text.trim().isEmpty) return;
    setState(() { busy = true; error = null; result = null; skipped.clear(); });
    try {
      await s.flushEdits();
      result = await s.api!.revise(s.slug!, ctl.text.trim(), scenes: widget.scenes, allowGlobal: widget.allowGlobal);
    } on ApiException catch (e) {
      error = e.message;
    }
    if (mounted) setState(() => busy = false);
  }

  Future<void> apply({bool recheck = false}) async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      final next = takeChanges((s.project!['script'] as Json?) ?? const {}, result!['proposal'] as Json, ((result!['changes'] as List?) ?? []).cast<Json>(), skipped);
      await s.api!.saveScript(s.slug!, next, 'AI edit: ${ctl.text.trim()}');
      await s.reload();
      if (recheck) await s.run('review');
      if (mounted) { Navigator.pop(context, true); toast(context, recheck ? 'Applied. Checking it again now.' : 'Applied. The parts that changed will be made again.'); }
    } on ApiException catch (e) {
      if (mounted) { setState(() => busy = false); toast(context, e.message, error: true); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final changes = ((result?['changes'] as List?) ?? []).cast<Json>();
    final warnings = ((result?['warnings'] as List?) ?? []).cast<String>();
    final reverted = ((result?['reverted'] as List?) ?? []).cast<String>();
    final script = Scope.of(context).project?['script'];
    final separable = changes.length > 1 && changes.every((c) => _separable.contains(c['field']));
    final taken = changes.length - changes.where((c) => skipped.contains(changeKey(c))).length;
    final reviewed = Scope.of(context).project?['review'] != null;
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.title, style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          Text(widget.scenes.isEmpty ? 'Changes can touch any part of the script.' : 'Only scene ${widget.scenes.map((id) => sceneNo(script, id)).join(', ')}${widget.allowGlobal ? ' and the hook/title/call to action' : ''} can change — everything else is locked.',
              style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          const SizedBox(height: 14),
          TextField(controller: ctl, maxLines: 3, minLines: 2, decoration: const InputDecoration(hintText: 'Say what to change, e.g. "make the hook about the 7% battery"')),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 4, children: [for (final q in quick) ActionChip(label: Text(q, style: const TextStyle(fontSize: 12)), onPressed: () => setState(() => ctl.text = q))]),
          const SizedBox(height: 14),
          if (result == null)
            SizedBox(width: double.infinity, child: FilledButton.icon(onPressed: busy ? null : ask, icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.auto_fix_high), label: Text(busy ? 'Thinking…' : 'Suggest an edit'))),
          if (error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(error!, style: const TextStyle(color: Palette.bad))),
          if (result != null) ...[
            Row(children: [
              Text('Proposed changes', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
              const Spacer(),
              Pill('via ${result!['provider']}${result!['repaired'] == true ? ' (self-repaired)' : ''}'),
            ]),
            const SizedBox(height: 8),
            if (changes.isEmpty) const Text('The AI suggested no changes. Try rephrasing.'),
            if (separable) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('Untick anything you want to keep as it is.', style: t.textTheme.bodySmall)),
            for (final c in changes)
              _DiffTile(
                c,
                script: script,
                taken: separable ? !skipped.contains(changeKey(c)) : null,
                onTake: (on) => setState(() => on ? skipped.remove(changeKey(c)) : skipped.add(changeKey(c))),
              ),
            for (final w in warnings) Padding(padding: const EdgeInsets.only(top: 6), child: Row(children: [const Icon(Icons.warning_amber, size: 16, color: Palette.warn), const SizedBox(width: 6), Expanded(child: Text(w, style: t.textTheme.bodySmall))])),
            if (reverted.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Kept unchanged (out of scope): ${reverted.join(', ')}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
            const SizedBox(height: 14),
            Row(children: [
              Expanded(child: OutlinedButton(onPressed: busy ? null : () => setState(() => result = null), child: const Text('Try again'))),
              const SizedBox(width: 10),
              Expanded(child: FilledButton(onPressed: busy || taken == 0 ? null : apply, child: Text(separable && taken < changes.length ? 'Apply $taken of ${changes.length}' : 'Apply'))),
            ]),
            if (reviewed) Center(child: TextButton.icon(onPressed: busy || taken == 0 ? null : () => apply(recheck: true), icon: const Icon(Icons.fact_check_outlined, size: 16), label: const Text('Apply and check again'))),
          ],
        ]),
      ),
    );
  }
}

class _DiffTile extends StatelessWidget {
  const _DiffTile(this.c, {this.script, this.taken, required this.onTake});
  final Json c;
  final dynamic script;
  /// Null when the changes can only be applied together.
  final bool? taken;
  final void Function(bool) onTake;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(border: Border.all(color: t.colorScheme.outlineVariant), borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(fieldLabel(c, script), style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700, color: t.colorScheme.primary))),
          if (taken != null) Checkbox(value: taken, visualDensity: VisualDensity.compact, semanticLabel: 'Take this change', onChanged: (v) => onTake(v == true)),
        ]),
        const SizedBox(height: 6),
        Text('${c['from'] ?? '—'}', style: t.textTheme.bodyMedium?.copyWith(decoration: TextDecoration.lineThrough, color: Palette.bad.withValues(alpha: .85))),
        const SizedBox(height: 4),
        Text('${c['to'] ?? '—'}', style: t.textTheme.bodyMedium?.copyWith(color: Palette.ok, fontWeight: FontWeight.w600)),
      ]),
    );
  }
}

/// Backtrace: which edit made the video out of date, step by step.
class WhySheet extends StatefulWidget {
  const WhySheet({super.key});
  @override
  State<WhySheet> createState() => _WhySheetState();
}

class _WhySheetState extends State<WhySheet> {
  List<Json>? trace;
  @override
  void initState() {
    super.initState();
    final s = Scope.read(context);
    // Trace from the last stale node so the chain shows every hop from the original edit.
    final stale = s.nodes.where((n) => n['status'] == 'stale' || n['status'] == 'missing').toList();
    final target = stale.isEmpty ? 'render' : (stale.any((n) => n['id'] == 'meta') ? 'meta' : '${stale.last['id']}');
    s.api!.plan(s.slug!, trace: target == 'meta' ? 'qa' : target).then((r) => setState(() => trace = ((r['trace'] as List?) ?? []).cast<Json>()));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Why does this need to be made again?', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 4),
        Text('Each step remembers exactly what it was built from. Only steps downstream of your edit run again.', style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 16),
        if (trace == null) const Center(child: CircularProgressIndicator()) else
          for (var i = 0; i < trace!.length; i++) _Hop(trace![i], first: i == 0, last: i == trace!.length - 1),
        if (trace != null && trace!.isEmpty) const Text('Everything is up to date.'),
      ]),
    );
  }
}

class _Hop extends StatelessWidget {
  const _Hop(this.n, {required this.first, required this.last});
  final Json n;
  final bool first, last;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final root = first;
    final reasons = ((n['reasons'] as List?) ?? []).cast<String>();
    return IntrinsicHeight(
      child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(width: 28, child: Column(children: [
          Container(width: 14, height: 14, margin: const EdgeInsets.only(top: 3), decoration: BoxDecoration(shape: BoxShape.circle, color: root ? Palette.warn : t.colorScheme.outline)),
          if (!last) Expanded(child: Container(width: 2, color: t.colorScheme.outlineVariant)),
        ])),
        Expanded(child: Padding(
          padding: const EdgeInsets.only(bottom: 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [Text('${n['label']}', style: const TextStyle(fontWeight: FontWeight.w700)), const SizedBox(width: 8), if (root) const Pill('your edit', color: Palette.warn)]),
            for (final r in reasons) Text(r, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          ]),
        )),
      ]),
    );
  }
}

class HistorySheet extends StatefulWidget {
  const HistorySheet({super.key});
  @override
  State<HistorySheet> createState() => _HistorySheetState();
}

class _HistorySheetState extends State<HistorySheet> {
  bool busy = false;
  Future<void> restore(int rev) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Go back to version $rev?'),
        content: const Text('Your current script stays in history, so you can undo this too. The parts that changed will be made again.'),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Restore'))],
      ),
    );
    if (ok != true || !mounted) return;
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      await s.flushEdits();
      await s.api!.restore(s.slug!, rev);
      await s.reload();
      if (mounted) { Navigator.pop(context); toast(context, 'Restored version $rev'); }
    } on ApiException catch (e) {
      if (mounted) { setState(() => busy = false); toast(context, e.message, error: true); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final revs = (((Scope.of(context).project?['history']) as List?) ?? []).cast<Json>().reversed.toList();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Script history', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 10),
        if (revs.isEmpty) const Text('No edits yet.'),
        Flexible(child: ListView(shrinkWrap: true, children: [
          for (var i = 0; i < revs.length; i++)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: CircleAvatar(radius: 16, child: Text('${revs[i]['rev']}', style: const TextStyle(fontSize: 12))),
              title: Text('${revs[i]['reason']}'),
              onTap: () => _preview(revs[i]['rev'] as int),
              subtitle: Text(_ago(DateTime.tryParse('${revs[i]['at']}'))),
              trailing: i == 0 ? const Pill('current') : Wrap(spacing: 4, children: [
                Tooltip(message: 'Blind A/B: is the current script better than this one?', child: TextButton(onPressed: busy || Scope.of(context).busy ? null : () async { final rev = revs[i]['rev'] as int; final st = Scope.read(context); final m = ScaffoldMessenger.of(context); Navigator.pop(context); try { await st.run('compare', a: rev); } on ApiException catch (e) { m.showSnackBar(SnackBar(content: Text(e.message))); } }, child: const Text('Compare'))),
                TextButton(onPressed: busy ? null : () => restore(revs[i]['rev'] as int), child: const Text('Restore')),
              ]),
            ),
        ])),
      ]),
    );
  }

  Future<void> _preview(int rev) async {
    final s = Scope.read(context);
    try {
      final r = await s.api!.history(s.slug!, rev);
      if (!mounted) return;
      final script = r['script'] as Json;
      final scenes = (script['scenes'] as List).cast<Json>();
      await showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          title: Text('Version $rev'),
          content: SizedBox(
            width: 480,
            child: SingleChildScrollView(
              child: SelectableText([
                '${script['title']}',
                for (var i = 0; i < scenes.length; i++) '${i + 1}. ${scenes[i]['narration']}',
                '${script['cta'] ?? ''}',
              ].join('\n\n')),
            ),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close'))],
        ),
      );
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  String _ago(DateTime? d) {
    if (d == null) return '';
    final m = DateTime.now().difference(d.toLocal()).inMinutes;
    return m < 1 ? 'just now' : m < 60 ? '$m min ago' : m < 1440 ? '${m ~/ 60} h ago' : '${m ~/ 1440} d ago';
  }
}

/// Run a pipeline stage. If it would spend money, show exactly what and ask first.
Future<void> runStage(BuildContext context, String stage, {bool force = false, int? n, int? a, int? b, String? quality}) async {
  final s = Scope.read(context);
  try {
    await s.run(stage, force: force, n: n, a: a, b: b, quality: quality);
  } on ApiException catch (e) {
    if (e.status == 402 && e.data?['estimate'] != null && context.mounted) {
      final ok = await showSheet<bool>(context, (_) => EstimateSheet(estimate: e.data!['estimate'] as Json));
      if (ok == true) {
        try {
          await s.run(stage, force: force, confirm: true, n: n, a: a, b: b, quality: quality);
        } on ApiException catch (e2) {
          if (context.mounted) toast(context, e2.message, error: true);
        }
      }
    } else if (context.mounted) {
      toast(context, e.message, error: true);
    }
  }
}

class EstimateSheet extends StatelessWidget {
  const EstimateSheet({super.key, required this.estimate});
  final Json estimate;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final items = (estimate['items'] as List).cast<Json>();
    final prompts = ((estimate['prompts'] as List?) ?? []).cast<Json>();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [const Icon(Icons.payments_outlined, color: Palette.warn), const SizedBox(width: 10), Text('This uses paid services', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))]),
        const SizedBox(height: 6),
        Text('Nothing has been spent yet. Check the list, then continue.', style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 14),
        for (final i in items)
          ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.bolt, color: Palette.warn), title: Text('${i['label']} · ${i['count']}'), subtitle: Text('${i['detail']}')),
        if (prompts.isNotEmpty) ...[
          const SizedBox(height: 4),
          Text('Picture prompts that will be sent', style: t.textTheme.labelLarge),
          const SizedBox(height: 6),
          ConstrainedBox(
            constraints: const BoxConstraints(maxHeight: 180),
            child: ListView(shrinkWrap: true, children: [for (final p in prompts) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text('${p['scene']}: ${p['prompt']}', style: t.textTheme.bodySmall))]),
          ),
        ],
        const SizedBox(height: 16),
        Row(children: [
          Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(context, false), child: const Text('Not now'))),
          const SizedBox(width: 10),
          Expanded(child: FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Continue'))),
        ]),
      ]),
    );
  }
}
