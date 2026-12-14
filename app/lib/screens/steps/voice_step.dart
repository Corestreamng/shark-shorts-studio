import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../sheets.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../settings_screen.dart';
import '../../widgets/sample_player.dart';
import '../../widgets/voice_try_card.dart';

class VoiceStep extends StatefulWidget {
  const VoiceStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  State<VoiceStep> createState() => _VoiceStepState();
}

class _VoiceStepState extends State<VoiceStep> {
  final player = SampleAudioPlayer();
  Json? settings;
  int plays = 0;

  void go(StepId s) => widget.go(s);

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  @override
  void dispose() {
    player.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    try {
      final r = await Scope.read(context).api!.settings();
      if (mounted) setState(() => settings = r);
    } on ApiException {
      // the card simply stays hidden
    }
  }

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
        StepGuide(step: StepId.voice, go: go, checklist: false),
        const SizedBox(height: 10),
        if (script != null && settings != null && ((settings!['kokoro'] as Json?)?['installed'] == true) && tts == 'kokoro') ...[
          VoiceTryCard(
            key: ValueKey('try-${settings!['config']?['voice']?['kokoroVoice']}'),
            text: firstLines(((script['scenes'] as List).cast<Json>().take(2).map((x) => '${x['narration']}')).join(' ')),
            settings: settings!,
            hear: (voice, speed) async {
              final api = s.api!;
              final cur = ((settings!['pace'] as Json?)?['current'] as Json?) ?? const {};
              final pace = {...cur, 'lengthScale': ((cur['lengthScale'] as num?) ?? 1.0).toDouble() * speed};
              final r = await api.previewPace(pace, text: firstLines(((script['scenes'] as List).cast<Json>().take(2).map((x) => '${x['narration']}')).join(' ')), voice: voice, engine: 'kokoro');
              await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
            },
            save: (voice, speed) async {
              final api = s.api!;
              await api.saveSettings({'providers': {'tts': 'kokoro'}, 'voice': {'kokoroVoice': voice}});
              if (speed != 1.0) {
                final cur = ((settings!['pace'] as Json?)?['current'] as Json?) ?? const {};
                await api.savePace({...cur, 'lengthScale': ((cur['lengthScale'] as num?) ?? 1.0).toDouble() * speed});
              }
              await _loadSettings();
              await s.reload();
            },
          ),
          const SizedBox(height: 14),
        ],
        if (script == null)
          const Section(title: 'Voice', help: 'Write the script first, then the narration is spoken scene by scene.', child: SizedBox.shrink())
        else ...[
          Section(
            title: 'Narration',
            help: 'Each part is recorded on its own. Change one line and only that part is recorded again.',
            trailing: total == null ? null : Pill('${total.toStringAsFixed(1)}s', color: total >= range[0] && total <= range[1] ? Palette.ok : Palette.warn),
            child: Column(children: [
              if (tts == 'silent')
                _Warn('No voice is selected, so the video would be silent.', action: 'Choose voice', onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen()))),
              if (total != null && (total < range[0] || total > range[1]))
                _Warn('Length ${total.toStringAsFixed(0)}s is outside the ${range[0]}–${range[1]}s best range for this kind of video.'),
              for (final sc in (script['scenes'] as List).cast<Json>())
                _SceneRow(sc: sc, node: node('voice:${sc['id']}'), seconds: ((timing?['scenes'] as List?)?.cast<Json>().cast<Json?>().firstWhere((x) => x!['id'] == sc['id'], orElse: () => null)?['duration'] as num?)?.toDouble()),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: FilledButton.icon(onPressed: s.busy ? null : () => runStage(context, 'voice'), icon: const Icon(Icons.record_voice_over), label: Text(s.busy ? 'Working…' : 'Voice what changed'))),
                const SizedBox(width: 8),
                Text('Voice: ${tts == 'kokoro' ? 'free natural voice' : tts}', style: t.textTheme.bodySmall),
              ]),
            ]),
          ),
        ],
        const SizedBox(height: 8),
        StepChecklist(step: StepId.voice, go: go),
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
