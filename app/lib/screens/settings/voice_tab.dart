import 'package:flutter/material.dart';
import '../../api.dart';
import '../../widgets/common.dart';
import '../../widgets/voice_installer.dart';
import '../pace_card.dart';

/// Voice & Pacing tab: engine selection, narrator picker, and speaking-pace preview.
class VoiceTab extends StatelessWidget {
  const VoiceTab({
    super.key,
    required this.settings,
    required this.tts,
    required this.piperModel,
    required this.kokoroVoice,
    required this.elevenLabsCtrl,
    required this.onTtsChanged,
    required this.onPiperChanged,
    required this.onKokoroChanged,
    required this.onSave,
    required this.onRemoveElevenLabsKey,
    required this.onOpenResources,
    required this.onReload,
    required this.onPaceSaved,
  });

  final Json settings;
  final String tts;
  final String piperModel;
  final String kokoroVoice;
  final TextEditingController elevenLabsCtrl;
  final ValueChanged<String> onTtsChanged;
  final ValueChanged<String> onPiperChanged;
  final ValueChanged<String> onKokoroChanged;
  final VoidCallback onSave;
  final VoidCallback onRemoveElevenLabsKey;
  final VoidCallback onOpenResources;
  final VoidCallback onReload;
  final ValueChanged<Json> onPaceSaved;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final voices = (settings['piperVoices'] as List).cast<Json>();
    final keys = settings['keys'] as Json;
    final hasKey = keys['ELEVENLABS_API_KEY'] == true;

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Section(
        title: 'Voice engine',
        help: 'Kokoro is free, natural and runs on your computer. ElevenLabs is paid and most expressive.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          DropdownButtonFormField<String>(
            initialValue: const ['silent', 'kokoro', 'piper', 'espeak', 'elevenlabs'].contains(tts) ? tts : 'silent',
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Engine'),
            items: const [
              DropdownMenuItem(value: 'kokoro', child: Text('Kokoro — free, natural (recommended)', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'piper', child: Text('Piper — free, lightest', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'elevenlabs', child: Text('ElevenLabs — paid, best quality', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'espeak', child: Text('eSpeak — free, robotic', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'silent', child: Text('No voice (drafts only)', overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => onTtsChanged(v ?? 'silent'),
          ),
          if (tts == 'piper') ...[
            const SizedBox(height: 10),
            if (voices.isEmpty)
              Text('No Piper voice found. Download one in System → Resources & models.', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn))
            else
              DropdownButtonFormField<String>(
                initialValue: voices.any((v) => v['path'] == piperModel) ? piperModel : null,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Piper voice'),
                items: [for (final v in voices) DropdownMenuItem(value: '${v['path']}', child: Text('${v['name']}', overflow: TextOverflow.ellipsis))],
                onChanged: (v) => onPiperChanged(v ?? ''),
              ),
            if (voices.isEmpty) ...[
              const SizedBox(height: 8),
              OutlinedButton.icon(onPressed: onOpenResources, icon: const Icon(Icons.extension_outlined), label: const Text('Download Piper voices')),
            ],
          ],
          if (tts == 'kokoro') ...[
            const SizedBox(height: 10),
            if (settings['kokoro']?['installed'] != true)
              VoiceInstaller(onDone: onReload)
            else
              KokoroVoicePicker(
                voices: ((settings['kokoro']['voices'] as List?) ?? const []).cast<String>(),
                value: kokoroVoice,
                pace: settings['pace']?['current'] as Json?,
                engine: tts,
                onChanged: onKokoroChanged,
              ),
          ],
          if (tts == 'elevenlabs') ...[
            const SizedBox(height: 10),
            TextField(
              controller: elevenLabsCtrl,
              obscureText: true,
              decoration: InputDecoration(
                labelText: 'ElevenLabs API key',
                helperText: hasKey ? 'Saved ✓ — leave blank to keep' : null,
                suffixIcon: hasKey ? IconButton(tooltip: 'Remove saved key', icon: const Icon(Icons.delete_outline), onPressed: onRemoveElevenLabsKey) : null,
              ),
            ),
          ],
          const SizedBox(height: 12),
          Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: onSave, child: const Text('Save voice'))),
        ]),
      ),
      if (settings['pace'] is Map) ...[
        const SizedBox(height: 12),
        PaceCard(
          key: ValueKey('${settings['pace']}-$tts-$kokoroVoice-$piperModel'),
          pace: settings['pace'] as Json,
          engine: tts,
          voice: tts == 'kokoro' ? kokoroVoice : (tts == 'piper' && piperModel.isNotEmpty ? piperModel : null),
          onSaved: onPaceSaved,
        ),
      ],
    ]);
  }
}
