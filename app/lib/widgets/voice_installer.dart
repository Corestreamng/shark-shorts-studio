import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import 'common.dart';

/// Downloads the free local voice (Kokoro) on the engine, with live progress. Used when the voice isn't installed yet.
class VoiceInstaller extends StatefulWidget {
  const VoiceInstaller({super.key, required this.onDone});
  final VoidCallback onDone;
  @override
  State<VoiceInstaller> createState() => _VoiceInstallerState();
}

class _VoiceInstallerState extends State<VoiceInstaller> {
  bool running = false;
  bool small = false;
  String line = '';
  String? error;
  Timer? timer;

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _start() async {
    final api = Scope.read(context).api!;
    setState(() { running = true; error = null; line = 'Starting…'; });
    try {
      await api.installVoice(small: small);
    } on ApiException catch (e) {
      setState(() { running = false; error = e.message; });
      return;
    }
    timer = Timer.periodic(const Duration(seconds: 2), (_) => _poll());
  }

  Future<void> _poll() async {
    try {
      final r = await Scope.read(context).api!.voiceInstallStatus();
      final job = r['job'] as Json?;
      final log = ((job?['log'] as List?) ?? const []).cast<String>();
      final st = job?['state'];
      if (!mounted) return;
      setState(() => line = log.isEmpty ? line : log.last.replaceAll(RegExp(r'\s+'), ' ').trim());
      if (st != 'running') {
        timer?.cancel();
        setState(() { running = false; if (st == 'error') error = '${job?['error'] ?? 'The install failed.'}'; });
        if (st == 'done' && r['installed'] == true) widget.onDone();
      }
    } on ApiException {
      // transient; the next tick retries
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('The free local voice (Kokoro) isn\'t installed on this engine yet.', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn)),
      const SizedBox(height: 8),
      if (running) ...[
        const LinearProgressIndicator(),
        const SizedBox(height: 6),
        Text(line, style: t.textTheme.bodySmall, maxLines: 2, overflow: TextOverflow.ellipsis),
      ] else ...[
        Wrap(spacing: 12, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.tonalIcon(onPressed: _start, icon: const Icon(Icons.download), label: Text(small ? 'Install voice (about 180 MB)' : 'Install voice (about 330 MB)')),
          Row(mainAxisSize: MainAxisSize.min, children: [
            Switch(value: small, onChanged: (v) => setState(() => small = v)),
            const Text('Smaller model'),
          ]),
        ]),
        if (error != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(error!, style: t.textTheme.bodySmall?.copyWith(color: Palette.bad))),
      ],
    ]);
  }
}
