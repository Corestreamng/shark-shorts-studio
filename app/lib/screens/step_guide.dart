import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/voice_installer.dart';
import 'project_screen.dart';
import 'sheets.dart';

/// The checklist the engine computed for one step (plain-language; the same data the command line prints).
Json? checklistStep(BuildContext context, StepId id) {
  final cl = Scope.of(context).project?['checklist'] as Json?;
  for (final s in ((cl?['steps'] as List?) ?? const []).cast<Json>()) {
    if (s['id'] == id.name) return s;
  }
  return null;
}

/// Do what a checklist item or the Next button asks: make something, go to another step, or install the voice.
Future<void> doFix(BuildContext context, Json fix, void Function(StepId) go) async {
  switch (fix['action']) {
    case 'run':
      await runStage(context, '${fix['stage']}');
    case 'go':
      go(StepId.values.byName('${fix['step']}'));
    case 'install-voice':
      await showSheet(context, (c) => Padding(
        padding: const EdgeInsets.all(20),
        child: VoiceInstaller(onDone: () { Navigator.pop(c); Scope.read(context).reload(); }),
      ));
  }
}

/// Top of every step: where you are, what happens here, what is yours to decide, and what's ready to move on.
class StepGuide extends StatelessWidget {
  const StepGuide({super.key, required this.step, required this.go, this.checklist = true});
  final StepId step;
  final void Function(StepId) go;

  /// Show "Ready to move on?" right here. Steps with a preview turn this off and place [StepChecklist] after the preview.
  final bool checklist;

  @override
  Widget build(BuildContext context) {
    final s = checklistStep(context, step);
    if (s == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final steps = ((Scope.of(context).project?['checklist']?['steps'] as List?) ?? const []).cast<Json>();
    final turn = ((s['yourTurn'] as List?) ?? const []).cast<Json>();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Semantics(
        label: 'Step ${s['number']} of 5, ${s['title']}',
        child: Row(children: [
          for (final x in steps)
            Expanded(child: Container(
              height: 5,
              margin: const EdgeInsets.only(right: 4),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(3),
                color: x['id'] == step.name ? t.colorScheme.primary : x['ready'] == true ? Palette.ok.withValues(alpha: .7) : t.colorScheme.outlineVariant,
              ),
            )),
        ]),
      ),
      const SizedBox(height: 10),
      Text('Step ${s['number']} of 5 · ${s['title']}', style: t.textTheme.labelLarge?.copyWith(color: t.colorScheme.primary, fontWeight: FontWeight.w800)),
      const SizedBox(height: 2),
      Text('${s['goal']}', style: t.textTheme.bodyMedium),
      const SizedBox(height: 12),
      Card(child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Your turn', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 6),
          for (final y in turn)
            Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Row(children: [
              Icon(y['required'] == true ? Icons.edit_outlined : Icons.tune, size: 16, color: t.colorScheme.outline),
              const SizedBox(width: 8),
              Expanded(child: Text('${y['text']}')),
              Pill(y['required'] == true ? 'Required' : 'Optional', color: y['required'] == true ? t.colorScheme.primary : t.colorScheme.outline),
            ])),
        ]),
      )),
      if (checklist) ...[const SizedBox(height: 8), StepChecklist(step: step, go: go)],
    ]);
  }
}

/// "Ready to move on?": what is done and what is left on this step, with a button to fix each open item.
class StepChecklist extends StatelessWidget {
  const StepChecklist({super.key, required this.step, required this.go});
  final StepId step;
  final void Function(StepId) go;

  @override
  Widget build(BuildContext context) {
    final s = checklistStep(context, step);
    if (s == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final items = ((s['items'] as List?) ?? const []).cast<Json>();
    final ready = s['ready'] == true;
    final qaChecks = ((Scope.of(context).project?['qa'] as Json?)?['checks'] as List?)?.cast<Json>() ?? const [];
    final warnCount = step == StepId.publish ? qaChecks.where((c) => c['level'] != 'pass').length : 0;
    final hasPublishWarnings = ready && warnCount > 0;
    return Card(child: Theme(
        data: t.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          key: ValueKey('${step.name}-$ready-$warnCount'),
          initiallyExpanded: !ready,
          title: Text(
            hasPublishWarnings ? 'Ready with $warnCount to look at' : (ready ? 'All set' : 'Ready to move on?'),
            style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
          ),
          subtitle: Text(hasPublishWarnings ? '${s['readyCount']} of ${s['total']} ready · check warnings above' : '${s['readyCount']} of ${s['total']} ready'),
          leading: Icon(
            hasPublishWarnings ? Icons.warning_amber_rounded : (ready ? Icons.check_circle : Icons.checklist),
            color: hasPublishWarnings ? Palette.warn : (ready ? Palette.ok : t.colorScheme.primary),
          ),
          childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 10),
          children: [for (final i in items) _ItemRow(item: i, go: go)],
        ),
      ));
  }
}

class _ItemRow extends StatelessWidget {
  const _ItemRow({required this.item, required this.go});
  final Json item;
  final void Function(StepId) go;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final st = '${item['status']}';
    final (icon, color, word) = switch (st) {
      'ready' => (Icons.check_circle, Palette.ok, 'Ready'),
      'attention' => (Icons.error_outline, Palette.warn, 'Needs a look'),
      'blocked' => (Icons.cancel, Palette.bad, 'Must be fixed'),
      _ => (Icons.radio_button_unchecked, t.colorScheme.outline, 'Not started'),
    };
    final fix = item['fix'] as Json?;
    final detail = '${item['detail'] ?? ''}';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon, size: 20, color: color, semanticLabel: word),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${item['label']}', style: const TextStyle(fontWeight: FontWeight.w600)),
          if (detail.isNotEmpty) Text(detail, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ])),
        if (fix != null && st != 'ready')
          TextButton(onPressed: () => doFix(context, fix, go), child: Text('${fix['label']}')),
      ]),
    );
  }
}

/// Always visible at the bottom of a step: Back, how far along it is, and one Next button that says what happens.
class StepFooter extends StatelessWidget {
  const StepFooter({super.key, required this.step, required this.go});
  final StepId step;
  final void Function(StepId) go;

  @override
  Widget build(BuildContext context) {
    final s = checklistStep(context, step);
    if (s == null) return const SizedBox.shrink();
    final app = Scope.of(context);
    final t = Theme.of(context);
    final next = (s['next'] as Json?) ?? const {};
    final kind = '${next['kind']}';
    final ready = s['ready'] == true;
    final last = step == StepId.publish;
    final qaChecks = ((app.project?['qa'] as Json?)?['checks'] as List?)?.cast<Json>() ?? const [];
    final warnCount = last ? qaChecks.where((c) => c['level'] != 'pass').length : 0;
    final hasPublishWarnings = last && ready && warnCount > 0;
    final rawLabel = '${next['label']}';
    final label = app.busy
        ? 'Working…'
        : (hasPublishWarnings && rawLabel.toLowerCase().contains('all done')
            ? 'Ready ($warnCount warning${warnCount == 1 ? '' : 's'})'
            : rawLabel);
    VoidCallback? onNext;
    if (!app.busy) {
      if (kind == 'go') {
        onNext = () => go(StepId.values.byName('${next['target']}'));
      } else if (kind == 'run' || kind == 'install-voice') {
        onNext = () => doFix(context, kind == 'run' ? {'action': 'run', 'stage': next['stage']} : {'action': 'install-voice'}, go);
      } else if (!ready) {
        final why = '${next['because'] ?? 'Finish the list above first.'}';
        onNext = () => toast(context, why);
      }
    }
    return Material(
      color: t.colorScheme.surface,
      elevation: 3,
      child: SafeArea(
        top: false,
        child: Constrained(
          pad: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
          child: LayoutBuilder(builder: (context, box) {
            final narrow = box.maxWidth < 520;
            final back = step.index > 0
                ? TextButton.icon(onPressed: () => go(StepId.values[step.index - 1]), icon: const Icon(Icons.arrow_back, size: 18), label: const Text('Back'))
                : null;
            final count = Text(
              hasPublishWarnings
                  ? '${s['readyCount']} of ${s['total']} ready · $warnCount to look at'
                  : '${s['readyCount']} of ${s['total']} ready',
              style: t.textTheme.bodySmall?.copyWith(color: hasPublishWarnings ? Palette.warn : null),
            );
            final nextButton = FilledButton.icon(
              onPressed: onNext,
              icon: Icon(
                hasPublishWarnings ? Icons.warning_amber_rounded : (last && ready ? Icons.check : kind == 'run' ? Icons.play_arrow : Icons.arrow_forward),
                size: 18,
              ),
              label: Text(label, overflow: TextOverflow.ellipsis, maxLines: 1),
            );
            if (narrow) {
              // Phone: progress on its own line, then Back and a full-width Next (a long label never overflows).
              return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Padding(padding: const EdgeInsets.only(left: 4, bottom: 4), child: count),
                Row(children: [?back, if (back != null) const SizedBox(width: 8), Expanded(child: nextButton)]),
              ]);
            }
            return Row(children: [
              back ?? const SizedBox(width: 8),
              Expanded(child: Center(child: count)),
              nextButton,
            ]);
          }),
        ),
      ),
    );
  }
}
