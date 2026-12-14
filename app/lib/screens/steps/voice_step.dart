import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../sheets.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../settings_screen.dart';

class VoiceStep extends StatelessWidget {
  const VoiceStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final script = p['script'] as Json?;
    final timing = p['timing'] as Json?;
    final tts = (((s.health?['doctor'] as Json?)?['resolved'] as Json?)?['tts']) ?? '';
    final fmt = p['format'] as Json;
    final range = (fmt['targetSeconds'] as List).cast<num>();
    final total = (timing?['total'] as num?)?.toDouble();
    Json? node(String id) => s.nodes.cast<Json?>().firstWhere((n) => n!['id'] == id, orElse: () => null);

    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.voice, go: go),
        const SizedBox(height: 14),
        if (script == null)
          const Section(title: 'Voice', help: 'Write the script first, then the narration is spoken scene by scene.', child: SizedBox.shrink())
        else ...[
          Section(
            title: 'Narration',
            help: 'Each scene is voiced separately and cached. Edit one line and only that line is re-recorded.',
            trailing: total == null ? null : Pill('${total.toStringAsFixed(1)}s', color: total >= range[0] && total <= range[1] ? Palette.ok : Palette.warn),
            child: Column(children: [
              if (tts == 'silent')
                _Warn('No voice engine is selected, so the video would be silent.', action: 'Choose voice', onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen()))),
              if (total != null && (total < range[0] || total > range[1]))
                _Warn('Length ${total.toStringAsFixed(0)}s is outside the ${range[0]}–${range[1]}s sweet spot for this format.'),
              for (final sc in (script['scenes'] as List).cast<Json>())
                _SceneRow(sc: sc, node: node('voice:${sc['id']}'), seconds: ((timing?['scenes'] as List?)?.cast<Json>().cast<Json?>().firstWhere((x) => x!['id'] == sc['id'], orElse: () => null)?['duration'] as num?)?.toDouble()),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: FilledButton.icon(onPressed: s.busy ? null : () => runStage(context, 'voice'), icon: const Icon(Icons.record_voice_over), label: Text(s.busy ? 'Working…' : 'Voice what changed'))),
                const SizedBox(width: 8),
                Text('Engine: $tts', style: t.textTheme.bodySmall),
              ]),
            ]),
          ),
        ],
      ])),
    ]);
  }
}

class _Warn extends StatelessWidget {
  const _Warn(this.text, {this.action, this.onTap});
  final String text;
  final String? action;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Palette.warn.withValues(alpha: .12), borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          const Icon(Icons.warning_amber, color: Palette.warn, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text)),
          if (action != null) TextButton(onPressed: onTap, child: Text(action!)),
        ]),
      );
}

class _SceneRow extends StatelessWidget {
  const _SceneRow({required this.sc, required this.node, required this.seconds});
  final Json sc;
  final Json? node;
  final double? seconds;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final st = node?['status'];
    final fresh = st == 'fresh';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(fresh ? Icons.check_circle : Icons.sync_problem, size: 20, color: fresh ? Palette.ok : Palette.warn),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${sc['narration']}'),
          Text(fresh ? '${seconds?.toStringAsFixed(1) ?? '–'}s · up to date' : ((node?['reasons'] as List?)?.join(' ') ?? 'Not voiced yet'), style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ])),
      ]),
    );
  }
}
