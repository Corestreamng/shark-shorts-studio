import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../screens/steps/video_step.dart';
import '../widgets/common.dart';

/// First thing a new person sees: what it does, then sign up or sign in.
class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});
  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

enum _Mode { signUp, signIn, forgot }

class _WelcomeScreenState extends State<WelcomeScreen> {
  _Mode mode = _Mode.signUp;
  final name = TextEditingController(), email = TextEditingController(), password = TextEditingController();
  bool busy = false;
  String? error, sent;
  Map<String, String>? wanted;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final w = await Scope.read(context).saas?.peekWanted();
      if (mounted && w != null) setState(() => wanted = w);
    });
  }

  String? get _intentSummary {
    final w = wanted;
    if (w == null) return null;
    if (w['plan'] != null && w['plan']!.isNotEmpty) {
      final plan = w['plan']!.replaceFirst(RegExp(r'^(ours|own)-'), '');
      final pretty = plan.isEmpty ? w['plan']! : '${plan[0].toUpperCase()}${plan.substring(1)}';
      final per = w['per'] == 'year' ? 'yearly' : 'monthly';
      return 'Selected plan: $pretty ($per). Confirm your email to continue.';
    }
    if (w['ai'] == 'own') return 'You chose to bring your own AI. Sign up to connect your key.';
    final topic = (w['topic'] ?? '').trim();
    if (topic.isNotEmpty) return 'Your idea is saved: "$topic". Sign up to write the script.';
    final style = (w['style'] ?? '').trim();
    if (style.isNotEmpty) return 'Look saved. Sign up to make your video with it.';
    return null;
  }

  @override
  void dispose() {
    name.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final s = Scope.read(context).saas!;
    setState(() {
      busy = true;
      error = null;
      sent = null;
    });
    try {
      final mail = email.text.trim();
      switch (mode) {
        case _Mode.signUp:
          final r = await s.api.register(name.text.trim(), mail, password.text);
          if (mounted) {
            setState(() {
              sent = '${r['message']}';
              mode = _Mode.signIn;
            });
          }
        case _Mode.signIn:
          await s.accept(await s.api.login(mail, password.text));
        case _Mode.forgot:
          final r = await s.api.forgot(mail);
          if (mounted) setState(() => sent = '${r['message']}');
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _switch(_Mode m) => setState(() {
        mode = m;
        error = null;
        sent = null;
      });

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context).saas!;
    final t = Theme.of(context);
    final video = '${s.content['sample_video_url'] ?? ''}';
    final message = error ?? s.error;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Center(child: StudioBrandTitle()),
                  const SizedBox(height: 10),
                  Text('${s.content['intro_text'] ?? 'Turn one idea into a narrated vertical video.'}', textAlign: TextAlign.center, style: t.textTheme.titleMedium),
                  if (_intentSummary case final note?) ...[
                    const SizedBox(height: 12),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      decoration: BoxDecoration(
                        color: t.colorScheme.primaryContainer.withValues(alpha: .45),
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: t.colorScheme.primary.withValues(alpha: .35)),
                      ),
                      child: Row(children: [
                        Icon(Icons.bookmark_added_outlined, size: 18, color: t.colorScheme.primary),
                        const SizedBox(width: 8),
                        Expanded(child: Text(note, style: t.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w600))),
                      ]),
                    ),
                  ],
                  if (video.startsWith('https://')) ...[
                    const SizedBox(height: 14),
                    SizedBox(height: 280, child: ClipPlayer(url: video, muted: true)),
                  ],
                  const SizedBox(height: 18),
                  if (s.content['google'] == true && mode != _Mode.forgot) ...[
                    OutlinedButton.icon(onPressed: busy ? null : s.google, icon: const Icon(Icons.account_circle_outlined), label: const Text('Continue with Google')),
                    const Padding(padding: EdgeInsets.symmetric(vertical: 10), child: Center(child: Text('or with email'))),
                  ],
                  AutofillGroup(
                    child: Column(children: [
                      if (mode == _Mode.signUp) ...[
                        TextField(controller: name, autofillHints: const [AutofillHints.name], textInputAction: TextInputAction.next, decoration: const InputDecoration(labelText: 'Your name')),
                        const SizedBox(height: 10),
                      ],
                      TextField(controller: email, keyboardType: TextInputType.emailAddress, autofillHints: const [AutofillHints.email], textInputAction: TextInputAction.next, decoration: const InputDecoration(labelText: 'Email')),
                      if (mode != _Mode.forgot) ...[
                        const SizedBox(height: 10),
                        TextField(
                          controller: password,
                          obscureText: true,
                          autofillHints: [mode == _Mode.signUp ? AutofillHints.newPassword : AutofillHints.password],
                          onSubmitted: (_) => _submit(),
                          decoration: InputDecoration(labelText: 'Password', helperText: mode == _Mode.signUp ? 'At least 10 characters' : null),
                        ),
                      ],
                    ]),
                  ),
                  if (message != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(message, style: TextStyle(color: t.colorScheme.error))),
                  if (sent != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(sent!, style: TextStyle(color: t.colorScheme.primary))),
                  const SizedBox(height: 14),
                  FilledButton(
                    onPressed: busy ? null : _submit,
                    child: Text(switch (mode) { _Mode.signUp => 'Create free account', _Mode.signIn => 'Sign in', _Mode.forgot => 'Email me a reset link' }),
                  ),
                  if (mode == _Mode.signUp) TextButton(onPressed: () => _switch(_Mode.signIn), child: const Text('I already have an account')),
                  if (mode == _Mode.signIn) ...[
                    TextButton(onPressed: () => _switch(_Mode.forgot), child: const Text('Forgot password?')),
                    TextButton(onPressed: () => _switch(_Mode.signUp), child: const Text('Create an account')),
                  ],
                  if (mode == _Mode.forgot) TextButton(onPressed: () => _switch(_Mode.signIn), child: const Text('Back to sign in')),
                  Wrap(alignment: WrapAlignment.center, children: [
                    TextButton(onPressed: () => launchUrl(Uri.parse('${s.api.base}/privacy')), child: const Text('Privacy')),
                    TextButton(onPressed: () => launchUrl(Uri.parse('${s.api.base}/terms')), child: const Text('Terms')),
                  ]),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
