import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import 'connect_ai.dart';
import 'help.dart';
import 'plan_screen.dart';
import '../screens/guide_screen.dart';
import '../version.dart';

/// Account, AI, usage and deletion. Also the one-time "choose your AI" step right after signing up.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key, this.firstRun = false});
  final bool firstRun;
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
  Json? account;
  String? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    final state = Scope.read(context), s = state.saas!;
    try {
      final a = await s.api.account(s.token!);
      if (!mounted) return;
      state.setAccount(a);
      setState(() => account = a);
    } on ApiException catch (e) {
      if (e.status == 401 && mounted) {
        await Scope.read(context).signOut();
      } else if (mounted) {
        setState(() => error = e.message);
      }
    }
  }

  void _saved(Json a) {
    Scope.read(context).setAccount(a);
    setState(() => account = a);
    toast(context, 'Saved');
    if (widget.firstRun) Scope.read(context).finishAiSetup();
  }

  Future<void> _delete() async {
    final state = Scope.read(context);
    final sure = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete your account?'),
        content: const Text('Your videos, scripts and saved AI key are removed for good. This cannot be undone.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep it')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete everything')),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    try {
      await state.saas!.api.deleteAccount(state.saas!.token!);
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
      await state.signOut(tellServer: false);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = Scope.of(context);
    final t = Theme.of(context);
    final a = account;
    return Scaffold(
      appBar: AppBar(title: Text(widget.firstRun ? 'Choose your AI' : 'Account')),
      body: a == null
          ? Center(child: error == null ? const CircularProgressIndicator() : Text(error!))
          : ListView(
              padding: const EdgeInsets.only(bottom: 40),
              children: [
                Constrained(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (widget.firstRun) ...[
                        Text('Who should write your scripts? You can change this any time.', style: t.textTheme.titleMedium),
                        const SizedBox(height: 12),
                      ] else ...[
                        ListTile(leading: const Icon(Icons.account_circle_outlined), title: Text('${a['user']['name']}'), subtitle: Text('${a['user']['email']}')),
                        SwitchListTile(title: const Text('Pro mode'), subtitle: const Text('Show prompts, fine controls and detailed progress.'), value: state.proMode, onChanged: state.setProMode),
                        if (a['plan'] != null) const PlanStrip(),
                        Text('Your AI', style: t.textTheme.titleMedium),
                      ],
                      ConnectAi(account: a, onSaved: _saved),
                      if (widget.firstRun)
                        TextButton(onPressed: state.finishAiSetup, child: const Text('Skip for now'))
                      else ...[
                        const Divider(height: 32),
                        ListTile(
                          leading: const Icon(Icons.storage_outlined),
                          title: Text('${((a['storage']['used'] as num) / 1048576).round()} MB of ${((a['storage']['limit'] as num) / 1048576).round()} MB used'),
                          subtitle: Text('Finished videos are kept for ${a['videoDays']} days. Download the ones you want to keep.'),
                        ),
                        ListTile(leading: const Icon(Icons.help_outline), title: const Text('Guide'), onTap: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const GuideScreen()))),
                        ListTile(leading: const Icon(Icons.support_agent), title: const Text('Contact support'), onTap: () => contactSupport(context)),
                        ListTile(leading: const Icon(Icons.flag_outlined), title: const Text('Report a problem with a video'), onTap: () => reportContent(context)),
                        ListTile(leading: const Icon(Icons.privacy_tip_outlined), title: const Text('Privacy policy'), onTap: () => launchUrl(Uri.parse('${state.saas!.api.base}/privacy'))),
                        ListTile(leading: const Icon(Icons.gavel_outlined), title: const Text('Terms'), onTap: () => launchUrl(Uri.parse('${state.saas!.api.base}/terms'))),
                        ListTile(
                          leading: const Icon(Icons.logout),
                          title: const Text('Sign out'),
                          onTap: () async {
                            Navigator.of(context).popUntil((r) => r.isFirst);
                            await state.signOut();
                          },
                        ),
                        ListTile(leading: Icon(Icons.delete_forever_outlined, color: t.colorScheme.error), title: Text('Delete account', style: TextStyle(color: t.colorScheme.error)), onTap: _delete),
                        Padding(padding: const EdgeInsets.all(16), child: Text('Version $appVersion', style: t.textTheme.bodySmall)),
                      ],
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

/// Lets a person flag something the AI wrote or drew; it reaches the admin dashboard.
Future<void> reportContent(BuildContext context, {String slug = ''}) async {
  final s = Scope.read(context).saas!;
  final text = TextEditingController();
  final send = await showDialog<bool>(
    context: context,
    builder: (c) => AlertDialog(
      title: const Text('Report a problem'),
      content: TextField(controller: text, maxLines: 4, maxLength: 1000, decoration: const InputDecoration(labelText: 'What was wrong or harmful?')),
      actions: [
        TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
        FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Send report')),
      ],
    ),
  );
  if (send != true || text.text.trim().isEmpty) return;
  try {
    await s.api.report(s.token!, slug, text.text.trim());
    if (context.mounted) toast(context, 'Thank you. We will look at it.');
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  }
}
