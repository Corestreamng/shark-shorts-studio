import 'package:flutter/material.dart';
import '../main.dart';
import '../theme.dart';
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
    final tk = AbyssalTokens.of(context);
    final s = Scope.of(context);
    final err = s.connectError ?? s.engineError;
    return Scaffold(
      body: Stack(
        fit: StackFit.expand,
        children: [
          const Positioned.fill(
            child: IgnorePointer(
              child: CustomPaint(painter: WavePainter(color: Color(0xFF5FE3D2), finGhost: true)),
            ),
          ),
          SafeArea(
            child: Center(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 500),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      WaveBanner(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const BrandMark(size: 56),
                                const SizedBox(width: 14),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text('Shark Shorts Studio', style: t.textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
                                      const SizedBox(height: 2),
                                      Text(
                                        'Desktop studio · Mobile LAN server · CLI',
                                        style: t.textTheme.labelMedium?.copyWith(color: Palette.seafoam),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Text(
                              'Connect to the studio engine that writes scripts, synthesizes voiceovers, and renders vertical shorts.',
                              style: t.textTheme.bodyMedium?.copyWith(color: const Color(0xFFBFEEE8).withValues(alpha: .88)),
                            ),
                            const SizedBox(height: 6),
                            TextButton.icon(
                              style: TextButton.styleFrom(foregroundColor: Palette.seafoam, padding: EdgeInsets.zero),
                              onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())),
                              icon: const Icon(Icons.help_outline, size: 18),
                              label: const Text('Read the guide'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      if (s.canStartLocalEngine) ...[
                        Section(
                          title: 'Local Studio (recommended)',
                          help: 'Run the full desktop studio, LAN phone server, and CLI right on this computer.',
                          trailing: Pill(err != null ? 'stopped' : 'ready', color: err != null ? tk.warn : tk.ok),
                          child: SizedBox(
                            width: double.infinity,
                            child: FilledButton.icon(
                              style: FilledButton.styleFrom(backgroundColor: tk.seafoam, foregroundColor: tk.isDark ? const Color(0xFF042229) : Colors.white),
                              onPressed: busy ? null : startLocal,
                              icon: const Icon(Icons.play_arrow),
                              label: const Text('Start Local Studio'),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],
                      Theme(
                        data: t.copyWith(dividerColor: Colors.transparent),
                        child: ExpansionTile(
                          initiallyExpanded: !s.canStartLocalEngine,
                          tilePadding: EdgeInsets.zero,
                          title: const Text('Connect to a remote server'),
                          subtitle: const Text('For connecting a phone or separate computer via URL & token.'),
                          children: [
                            Section(
                              title: '1 · Start the server',
                              help: 'On your studio computer run this command. It prints an address and token.',
                              child: Container(
                                width: double.infinity,
                                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                                decoration: BoxDecoration(
                                  color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(color: tk.border),
                                ),
                                child: Row(
                                  children: [
                                    Expanded(child: SelectableText('npm run serve -- --lan', style: TextStyle(fontFamily: 'monospace', color: tk.seafoam, fontWeight: FontWeight.w600))),
                                    IconButton(
                                      tooltip: 'Copy command',
                                      icon: const Icon(Icons.copy, size: 18),
                                      onPressed: () => copyText(context, 'npm run serve -- --lan', 'Copied server command'),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Section(
                              title: '2 · Connect',
                              help: 'On a phone, use the address shown as "phone:" in the terminal or desktop status bar.',
                              child: Column(
                                children: [
                                  TextField(controller: url, decoration: const InputDecoration(labelText: 'Server address'), keyboardType: TextInputType.url),
                                  const SizedBox(height: 12),
                                  TextField(controller: token, decoration: const InputDecoration(labelText: 'Token'), onSubmitted: (_) => go()),
                                  if (err != null) ...[
                                    const SizedBox(height: 10),
                                    Row(children: [
                                      Icon(Icons.error_outline, size: 18, color: tk.bad),
                                      const SizedBox(width: 8),
                                      Expanded(child: Text(err, style: TextStyle(color: tk.bad))),
                                    ]),
                                  ],
                                  const SizedBox(height: 16),
                                  SizedBox(
                                    width: double.infinity,
                                    child: FilledButton(
                                      onPressed: busy ? null : go,
                                      child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Connect'),
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
