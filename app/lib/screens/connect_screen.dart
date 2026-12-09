import 'package:flutter/material.dart';
import '../main.dart';
import '../widgets/common.dart';
import 'guide_screen.dart';

class ConnectScreen extends StatefulWidget {
  const ConnectScreen({super.key});
  @override
  State<ConnectScreen> createState() => _ConnectScreenState();
}

class _ConnectScreenState extends State<ConnectScreen> {
  final url = TextEditingController(text: 'http://127.0.0.1:8787');
  final token = TextEditingController();
  bool busy = false;

  Future<void> go() async {
    setState(() => busy = true);
    await Scope.read(context).connect(url.text, token.text);
    if (mounted) setState(() => busy = false);
  }

  Future<void> startLocal() async {
    setState(() => busy = true);
    await Scope.read(context).retryLocalEngine();
    if (mounted) setState(() => busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = Scope.of(context);
    final err = s.connectError ?? s.engineError;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 480),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.asset('assets/brand/logo.png', width: 64, height: 64, semanticLabel: 'Shark Shorts Studio logo')),
                const SizedBox(height: 12),
                Text('Shark Shorts Studio', style: t.textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 6),
                Text('Connect to the studio server that renders your videos: your computer, or a server you run.', style: t.textTheme.bodyLarge?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                TextButton.icon(onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())), icon: const Icon(Icons.help_outline, size: 18), label: const Text('Read the guide')),
                const SizedBox(height: 14),
                if (s.canStartLocalEngine) ...[
                  Section(
                    title: 'Built-in studio engine',
                    help: 'Run the full desktop studio, LAN phone server, and CLI right on this computer.',
                    child: SizedBox(
                      width: double.infinity,
                      child: FilledButton.tonalIcon(
                        onPressed: busy ? null : startLocal,
                        icon: const Icon(Icons.play_arrow),
                        label: const Text('Start built-in engine'),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                ],
                Section(
                  title: '1 · Start the server',
                  help: 'In the shark-shorts-studio folder run this. It prints a token.',
                  child: SelectableText('npm run serve -- --lan', style: TextStyle(fontFamily: 'monospace', color: t.colorScheme.primary)),
                ),
                const SizedBox(height: 12),
                Section(
                  title: '2 · Connect',
                  help: 'On a phone, use the address shown as "phone:" in the terminal.',
                  child: Column(children: [
                    TextField(controller: url, decoration: const InputDecoration(labelText: 'Server address'), keyboardType: TextInputType.url),
                    const SizedBox(height: 12),
                    TextField(controller: token, decoration: const InputDecoration(labelText: 'Token'), onSubmitted: (_) => go()),
                    if (err != null) ...[
                      const SizedBox(height: 10),
                      Row(children: [const Icon(Icons.error_outline, size: 18, color: Palette.bad), const SizedBox(width: 8), Expanded(child: Text(err, style: const TextStyle(color: Palette.bad)))]),
                    ],
                    const SizedBox(height: 16),
                    SizedBox(width: double.infinity, child: FilledButton(onPressed: busy ? null : go, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Connect'))),
                  ]),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
