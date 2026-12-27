import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../version.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'connect_ai.dart';
import 'plan_screen.dart';

/// Shown wherever the person is when their plan stops something: what happened, and the way forward.
Future<void> showLimit(BuildContext context, ApiException e) async {
  final limit = '${e.data?['limit'] ?? ''}';
  await showDialog<void>(
    context: context,
    builder: (c) => AlertDialog(
      title: Text(switch (limit) {
        'videos' => 'All videos used this month',
        'tokens' => 'All AI writing used this month',
        'length' => 'Too long for your plan',
        'projects' => 'No room for another project',
        'storage' => 'Your storage is full',
        _ => 'Your plan does not cover this',
      }),
      content: Text(e.message),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close')),
        if (limit == 'ai')
          FilledButton(
            onPressed: () {
              Navigator.pop(c);
              openConnectAi(context);
            },
            child: const Text('Connect your AI'),
          )
        else
          FilledButton(
            onPressed: () {
              Navigator.pop(c);
              openPlan(context);
            },
            child: Text(canBuyHere ? 'See plans' : 'See what is left'),
          ),
      ],
    ),
  );
}

Future<void> openConnectAi(BuildContext context) => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const _ConnectAiPage()));

class _ConnectAiPage extends StatelessWidget {
  const _ConnectAiPage();
  @override
  Widget build(BuildContext context) {
    final state = Scope.of(context), a = state.account;
    return Scaffold(
      appBar: AppBar(title: const Text('Your AI')),
      body: a == null
          ? const Center(child: Text('We could not load your account. Go back and try again.'))
          : ListView(children: [
              Constrained(
                child: ConnectAi(
                  account: a,
                  onSaved: (n) {
                    state.setAccount(n);
                    toast(context, 'Saved');
                    Navigator.pop(context);
                  },
                ),
              ),
            ]),
    );
  }
}

/// A message to the team. With a project open, its last steps go along, so nobody has to describe an error.
Future<void> contactSupport(BuildContext context, {String slug = ''}) async {
  final s = Scope.read(context).saas!;
  final text = TextEditingController();
  final send = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: const Text('Contact support'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextField(controller: text, autofocus: true, minLines: 3, maxLines: 8, maxLength: 4000, decoration: const InputDecoration(labelText: 'What do you need help with?')),
        Text(slug.isEmpty ? 'We answer by email.' : 'We answer by email. What happened last in this project is sent along, so we can see the problem.', style: Theme.of(c).textTheme.bodySmall),
      ]),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Send message')),
      ],
    ),
  );
  if (send != true || text.text.trim().isEmpty) return;
  try {
    await s.api.support(s.token!, slug, text.text.trim(), '$appVersion ${kIsWeb ? 'web' : defaultTargetPlatform.name}');
    if (context.mounted) toast(context, 'Message sent. We will answer by email.');
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  }
}

/// This app is too old for the service. Projects are safe; only the app has to change.
class UpdateScreen extends StatelessWidget {
  const UpdateScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                const BrandMark(size: 56),
                const SizedBox(height: 16),
                Text('Update the app', style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 8),
                const Text('This version no longer works with the service. Your projects and videos are safe.', textAlign: TextAlign.center),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () => kIsWeb
                      ? launchUrl(Uri.base.replace(queryParameters: {'v': DateTime.now().millisecondsSinceEpoch.toString()}), webOnlyWindowName: '_self')
                      : launchUrl(Uri.parse('https://play.google.com/store/apps/details?id=com.corestreamng.sharkshorts.cloud'), mode: LaunchMode.externalApplication),
                  child: const Text(kIsWeb ? 'Reload' : 'Open the store'),
                ),
              ]),
            ),
          ),
        ),
      );
}
