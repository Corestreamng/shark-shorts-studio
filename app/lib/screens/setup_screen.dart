import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/plain_checks.dart';
import 'settings_screen.dart';

/// Shown once, on a studio that cannot make a real video yet: what is missing, in order, with a button for each.
class SetupScreen extends StatelessWidget {
  const SetupScreen({super.key});

  static const _order = ['llm', 'tts', 'ffmpeg', 'hyperframes'];

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final checks = (((s.health?['doctor'] as Json?)?['checks'] as List?) ?? const []).cast<Json>();
    final needed = [for (final id in _order) ...checks.where((c) => c['id'] == id)];
    final ready = needed.every((c) => c['ok'] == true);
    return Scaffold(
      appBar: AppBar(title: const Text('Set up your studio')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(ready ? 'You are ready to make videos.' : 'A few things to connect, once.', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 12),
          for (final (i, c) in needed.indexed)
            Card(
              child: ListTile(
                leading: c['ok'] == true ? const Icon(Icons.check_circle, color: Palette.ok) : CircleAvatar(radius: 13, child: Text('${i + 1}')),
                title: Text(plainCheck(c).$1, style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(c['ok'] == true ? 'Ready' : plainCheck(c).$2),
                trailing: c['ok'] == true
                    ? null
                    : FilledButton.tonal(
                        onPressed: () async {
                          await Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const SettingsScreen()));
                          await s.refreshProjects();
                        },
                        child: const Text('Set up'),
                      ),
              ),
            ),
          const SizedBox(height: 16),
          FilledButton(onPressed: s.finishSetup, child: Text(ready ? 'Make my first video' : 'Skip for now')),
        ])),
      ]),
    );
  }
}
