import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../screens/guide_screen.dart';
import '../version.dart';
import 'connect_ai.dart';
import 'plan_screen.dart';
import 'settings_pages.dart';

/// The hosted service's Settings: everything a customer can change, one line each.
class AccountScreen extends StatefulWidget {
  const AccountScreen({super.key});
  @override
  State<AccountScreen> createState() => _AccountScreenState();
}

class _AccountScreenState extends State<AccountScreen> {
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
      if (mounted) state.setAccount(a);
    } on ApiException catch (e) {
      if (e.status == 401 && mounted) {
        await state.signOut();
      } else if (mounted) {
        setState(() => error = e.message);
      }
    }
  }

  Future<void> _open(Widget page) async {
    await Navigator.push(context, MaterialPageRoute<void>(builder: (_) => page));
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final state = Scope.of(context);
    final t = Theme.of(context);
    final a = state.account;
    Widget tile(IconData icon, String title, String? text, VoidCallback onTap, {Widget? trailing}) =>
        ListTile(leading: Icon(icon), title: Text(title), subtitle: text == null ? null : Text(text), trailing: trailing ?? const Icon(Icons.chevron_right), onTap: onTap);
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: a == null
          ? Center(child: error == null ? const CircularProgressIndicator() : Text(error!))
          : ListView(padding: const EdgeInsets.only(bottom: 40), children: [
              Constrained(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  tile(Icons.movie_outlined, 'My videos', 'Voice, look, length, presenter and channel for each new video', () => _open(const MyVideosScreen())),
                  tile(Icons.auto_awesome_outlined, 'AI and plan', _plan(a), () => _open(const PlanScreen())),
                  tile(Icons.account_circle_outlined, 'Account', '${a['user']['name']}, ${a['user']['email']}', () => _open(const YourAccountScreen())),
                  tile(Icons.notifications_outlined, 'Notifications', 'Choose which emails you get', () => _open(const NotificationsScreen())),
                  tile(Icons.storage_outlined, 'Storage', '${StorageScreen.size(a['storage']['used'] as num)} of ${StorageScreen.size(a['storage']['limit'] as num)} used', () => _open(const StorageScreen())),
                  tile(Icons.support_agent, 'Help and messages', 'Ask us, and read our answers', () => _open(const HelpScreen()),
                      trailing: ((a['unreadSupport'] as num?) ?? 0) > 0 ? Pill('${a['unreadSupport']} new') : null),
                  SwitchListTile(
                    secondary: const Icon(Icons.tune),
                    title: const Text('Pro view'),
                    subtitle: const Text('Prompts, fine controls and detailed progress. Off is the simple view.'),
                    value: state.proMode,
                    onChanged: state.setProMode,
                  ),
                  const Divider(height: 24),
                  tile(Icons.help_outline, 'Guide', null, () => _open(const GuideScreen())),
                  tile(Icons.privacy_tip_outlined, 'Privacy policy', null, () => launchUrl(Uri.parse('${state.saas!.api.base}/privacy'))),
                  tile(Icons.gavel_outlined, 'Terms', null, () => launchUrl(Uri.parse('${state.saas!.api.base}/terms'))),
                  tile(Icons.logout, 'Sign out', null, () async {
                    Navigator.of(context).popUntil((r) => r.isFirst);
                    await state.signOut();
                  }),
                  Padding(padding: const EdgeInsets.all(16), child: Text('Version $appVersion', style: t.textTheme.bodySmall)),
                ]),
              ),
            ]),
    );
  }

  String _plan(Json a) {
    final plan = a['plan'] as Json;
    final ai = a['ai'] as Json;
    final with_ = ai['mode'] == 'own' ? 'your own AI (${aiCompany(ai['provider'])})' : 'our AI';
    return ['${plan['plan']['name']} with $with_', if (ai['keyError'] != null) 'your key needs attention' else ?videosLeftText(plan)].join('. ');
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
