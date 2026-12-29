import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api.dart';
import '../main.dart';
import '../screens/presenter_picker.dart';
import '../screens/project_screen.dart';
import '../widgets/common.dart';
import '../widgets/paged_list.dart';
import '../widgets/sample_player.dart';
import '../widgets/voice_try_card.dart';
import 'help.dart';
import 'plan_screen.dart';

/// A settings page that loads something first, says why when it cannot, and offers to try again.
class _Loaded extends StatefulWidget {
  const _Loaded({required this.title, required this.load, required this.builder});
  final String title;
  final Future<Json> Function(BuildContext) load;
  final Widget Function(BuildContext, Json data, void Function(Json) replace) builder;
  @override
  State<_Loaded> createState() => _LoadedState();
}

class _LoadedState extends State<_Loaded> {
  Json? data;
  String? error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  Future<void> _load() async {
    setState(() => error = null);
    try {
      final d = await widget.load(context);
      if (mounted) setState(() => data = d);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: data == null
            ? Center(
                child: error == null
                    ? const CircularProgressIndicator()
                    : Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, textAlign: TextAlign.center), const SizedBox(height: 12), FilledButton(onPressed: _load, child: const Text('Try again'))]),
              )
            : ListView(padding: const EdgeInsets.only(bottom: 40), children: [Constrained(child: widget.builder(context, data!, (d) => setState(() => data = d)))]),
      );
}

/// Runs a change and says how it went. Returns false when the service refused.
Future<bool> _try(BuildContext context, Future<void> Function() work, [String? done]) async {
  try {
    await work();
    if (done != null && context.mounted) toast(context, done);
    return true;
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
    return false;
  }
}

/// What every new video starts with. A video already made keeps what it has.
class MyVideosScreen extends StatelessWidget {
  const MyVideosScreen({super.key});
  @override
  Widget build(BuildContext context) => _Loaded(
        title: 'My videos',
        load: (c) async {
          final api = Scope.read(c).api!;
          final settings = await api.settings();
          return {'settings': settings, 'catalog': await api.catalog()};
        },
        builder: (c, d, replace) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _MyVoice(settings: d['settings'] as Json),
          _NewVideoForm(settings: d['settings'] as Json, catalog: d['catalog'] as Json),
          if ((d['settings'] as Json)['presenters'] is Map) ...[
            const SizedBox(height: 20),
            PresenterSettingsCard(
              key: ValueKey((d['settings'] as Json)['presenters'].toString()),
              view: (d['settings'] as Json)['presenters'] as Json,
              onSaved: (p) => replace({...d, 'settings': {...(d['settings'] as Json), 'presenters': p}}),
            ),
          ],
        ]),
      );
}

/// Choosing the narrator by ear.
class _MyVoice extends StatefulWidget {
  const _MyVoice({required this.settings});
  final Json settings;
  @override
  State<_MyVoice> createState() => _MyVoiceState();
}

class _MyVoiceState extends State<_MyVoice> {
  final player = SampleAudioPlayer();
  int plays = 0;
  late Json settings = widget.settings;

  @override
  void dispose() {
    player.dispose();
    super.dispose();
  }

  Json get _pace => ((settings['pace'] as Json?)?['current'] as Json?) ?? const {};

  @override
  Widget build(BuildContext context) {
    final voices = ((settings['kokoro'] as Json?)?['voices'] as List?) ?? const [];
    final config = settings['config'] as Json?;
    final tts = '${(config?['providers'] as Json?)?['tts'] ?? ''}';
    if (voices.isEmpty) {
      if (tts != 'kokoro') return const SizedBox.shrink();
      return Padding(
        padding: const EdgeInsets.only(bottom: 16),
        child: Card(
          child: const ListTile(
            leading: Icon(Icons.record_voice_over_outlined),
            title: Text('Voices are not set up yet'),
            subtitle: Text('Your video still uses the default narrator. Ask support if this stays empty.'),
          ),
        ),
      );
    }
    if (tts != 'kokoro') return const SizedBox.shrink();
    final saved = (config?['newVideo'] as Json?) ?? const {};
    final api = Scope.read(context).api!;
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: VoiceTryCard(
        text: 'Here is how your next video could sound. Listen to the pace, and the pause between two sentences.',
        settings: settings,
        allowUsual: true,
        current: saved['kokoroVoice'] as String?,
        currentSpeed: (saved['voiceSpeed'] as num?)?.toDouble(),
        hear: (voice, speed, words, pauses) async {
          final pace = {..._pace, ...pauses, 'lengthScale': ((_pace['lengthScale'] as num?) ?? 1.0).toDouble() * speed};
          final r = await api.previewPace(pace, text: words, voice: voice.isEmpty ? null : voice);
          await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
        },
        save: (voice, speed) => api.saveSettings({'newVideo': {'kokoroVoice': voice.isEmpty ? null : voice, 'voiceSpeed': speed == 1.0 ? null : speed}}),
        savePauses: (pauses) async {
          final r = await api.savePace({..._pace, ...pauses});
          if (mounted) setState(() => settings = r);
        },
      ),
    );
  }
}

class _NewVideoForm extends StatefulWidget {
  const _NewVideoForm({required this.settings, required this.catalog});
  final Json settings, catalog;
  @override
  State<_NewVideoForm> createState() => _NewVideoFormState();
}

class _NewVideoFormState extends State<_NewVideoForm> {
  late final Json saved = Map<String, dynamic>.from(((widget.settings['config'] as Json?)?['newVideo'] as Map?) ?? const {});
  late String look = '${saved['style'] ?? ''}';
  late int length = (saved['durationSeconds'] as num?)?.round() ?? 0;
  late String presenter = saved['presenter'] is Map ? '${(saved['presenter'] as Map)['id']}' : '${saved['presenter'] ?? ''}';
  late final name = TextEditingController(text: '${(saved['channel'] as Map?)?['name'] ?? ''}');
  late final handle = TextEditingController(text: '${(saved['channel'] as Map?)?['handle'] ?? ''}');
  late final niche = TextEditingController(text: '${(saved['channel'] as Map?)?['niche'] ?? ''}');
  bool busy = false;

  @override
  void dispose() {
    name.dispose();
    handle.dispose();
    niche.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => busy = true);
    await _try(context, () async {
      await Scope.read(context).api!.saveSettings({
        'newVideo': {
          'style': look.isEmpty ? null : look,
          'durationSeconds': length == 0 ? null : length,
          'presenter': presenter.isEmpty ? null : presenter == 'none' ? 'none' : {'id': presenter},
          'channel': {'name': name.text.trim(), 'handle': handle.text.trim(), 'niche': niche.text.trim()},
        },
      });
    }, 'Saved. Your next video starts like this.');
    if (mounted) setState(() => busy = false);
  }

  Widget _pick<T>(String label, T value, Map<T, String> options, ValueChanged<T> onPick) => Padding(
        padding: const EdgeInsets.only(bottom: 14),
        child: DropdownButtonFormField<T>(
          initialValue: value,
          isExpanded: true,
          decoration: InputDecoration(labelText: label),
          items: [for (final o in {...options, if (!options.containsKey(value)) value: '$value'}.entries) DropdownMenuItem(value: o.key, child: Text(o.value, overflow: TextOverflow.ellipsis))],
          onChanged: (v) => setState(() => onPick(v as T)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final looks = ((widget.catalog['artStyles'] as List?) ?? const []).cast<Json>();
    final people = (((widget.settings['presenters'] as Json?)?['list'] as List?) ?? const []).cast<Json>();
    final max = ((Scope.of(context).account?['plan'] as Json?)?['maxSeconds'] as num?)?.toInt() ?? 300;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Each new video starts with these. You can still change them on any one video.', style: t.textTheme.bodyMedium),
      const SizedBox(height: 16),
      _pick('Look', look, {'': 'The one that suits the idea', for (final s in looks) '${s['id']}': '${s['label']}'}, (v) => look = v),
      _pick('Length', length, {0: 'Usual', for (final s in const [30, 45, 60, 90, 120]) if (s <= max) s: lengthOf(s)}, (v) => length = v),
      _pick('Presenter', presenter, {'': 'The usual', 'none': 'No presenter', for (final p in people) '${p['id']}': '${p['label']}'.split(' \u2014 ').first}, (v) => presenter = v),
      const SizedBox(height: 6),
      Text('Your channel', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 10),
      TextField(controller: name, maxLength: 60, decoration: const InputDecoration(labelText: 'Channel name')),
      TextField(controller: handle, maxLength: 40, decoration: const InputDecoration(labelText: 'Handle', hintText: '@yourchannel')),
      TextField(controller: niche, maxLength: 120, decoration: const InputDecoration(labelText: 'What your channel is about', hintText: 'Home cooking, football history, phone tips')),
      const SizedBox(height: 10),
      FilledButton(onPressed: busy ? null : _save, child: const Text('Save')),
    ]);
  }
}

/// Name, email, password, signed-in devices, a copy of the data, and deleting it all.
class YourAccountScreen extends StatelessWidget {
  const YourAccountScreen({super.key});
  @override
  Widget build(BuildContext context) => _Loaded(
        title: 'Account',
        load: (c) async {
          final s = Scope.read(c).saas!;
          return {'account': await s.api.account(s.token!), ...await s.api.devices(s.token!)};
        },
        builder: (c, d, replace) => _AccountForm(data: d, replace: replace),
      );
}

class _AccountForm extends StatefulWidget {
  const _AccountForm({required this.data, required this.replace});
  final Json data;
  final void Function(Json) replace;
  @override
  State<_AccountForm> createState() => _AccountFormState();
}

class _AccountFormState extends State<_AccountForm> {
  Json get user => (widget.data['account'] as Json)['user'] as Json;
  int _signedOut = 0;
  late final name = TextEditingController(text: '${user['name']}');

  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  /// A small form in a dialog. Returns what was typed, or null when closed.
  Future<List<String>?> _ask(String title, List<(String, bool)> fields, String action, {String? note}) async {
    final typed = [for (final _ in fields) TextEditingController()];
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (note != null) Text(note),
            for (var i = 0; i < fields.length; i++) ...[const SizedBox(height: 10), TextField(controller: typed[i], obscureText: fields[i].$2, decoration: InputDecoration(labelText: fields[i].$1))],
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(action)),
        ],
      ),
    );
    return ok == true ? [for (final t in typed) t.text] : null;
  }

  Future<void> _email() async {
    final r = await _ask('Change your email', [('New email', false), ('Your password', true)], 'Send the link');
    if (r == null || !mounted) return;
    final s = Scope.read(context).saas!;
    await _try(context, () => s.api.changeEmail(s.token!, r[0].trim(), r[1]), 'Check the new address and open the link we sent.');
  }

  Future<void> _password() async {
    final r = await _ask('Change your password', [('Current password', true), ('New password', true)], 'Change password');
    if (r == null || !mounted) return;
    final s = Scope.read(context).saas!;
    await _try(context, () => s.api.changePassword(s.token!, r[0], r[1]), 'Your password is changed.');
  }

  Future<void> _export() async {
    final s = Scope.read(context).saas!;
    await _try(context, () async {
      final data = await s.api.exportData(s.token!);
      await FilePicker.saveFile(fileName: 'my-data.json', bytes: utf8.encode(const JsonEncoder.withIndent('  ').convert(data)), dialogTitle: 'Save your data');
    });
  }

  Future<void> _delete() async {
    final state = Scope.read(context), s = state.saas!;
    final hasPassword = user['hasPassword'] == true;
    final r = await _ask('Delete your account?', [if (hasPassword) ('Your password', true)], 'Delete everything',
        note: 'Your videos, scripts and saved AI key are removed for good. This cannot be undone.${hasPassword ? '' : ' If you signed in with Google more than a few minutes ago, sign out and in again first.'}');
    if (r == null || !mounted) return;
    try {
      await s.api.deleteAccount(s.token!, password: hasPassword ? r[0] : null);
      if (mounted) Navigator.of(context).popUntil((r) => r.isFirst);
      await state.signOut(tellServer: false);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final devices = ((widget.data['devices'] as List?) ?? const []).cast<Json>();
    final hasPassword = user['hasPassword'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TextField(controller: name, inputFormatters: [LengthLimitingTextInputFormatter(80)], decoration: const InputDecoration(labelText: 'Your name')),
      Align(
        alignment: Alignment.centerLeft,
        child: FilledButton.tonal(
          onPressed: () async {
            final state = Scope.read(context), s = state.saas!;
            await _try(context, () async {
              final a = await s.api.updateAccount(s.token!, {'name': name.text.trim()});
              state.setAccount(a);
              widget.replace({...widget.data, 'account': a});
            }, 'Saved');
          },
          child: const Text('Save name'),
        ),
      ),
      const SizedBox(height: 10),
      ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.mail_outline), title: Text('${user['email']}'), subtitle: const Text('The address you sign in with'), trailing: hasPassword ? TextButton(onPressed: _email, child: const Text('Change')) : null),
      if (hasPassword) ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.lock_outline), title: const Text('Password'), trailing: TextButton(onPressed: _password, child: const Text('Change'))),
      const Divider(height: 32),
      Text('Signed-in devices', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
      PagedList(
        key: ValueKey(_signedOut),
        items: 'devices',
        empty: 'Only this one.',
        load: (page, _, _) {
          final s = Scope.read(context).saas!;
          return s.api.devices(s.token!, page: page);
        },
        item: (context, d) => ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.devices_outlined), title: Text('${d['name']}'), subtitle: Text(d['current'] == true ? 'This one' : d['lastUsed'] == null ? 'Signed in' : 'Last used ${dayOf(d['lastUsed'])}')),
      ),
      if (((widget.data['total'] as num?) ?? devices.length) > 1)
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton(
            onPressed: () async {
              final s = Scope.read(context).saas!;
              await _try(context, () async {
                widget.replace({...widget.data, ...await s.api.signOutOthers(s.token!)});
                if (mounted) setState(() => _signedOut++);
              }, 'Signed out everywhere else.');
            },
            child: const Text('Sign out everywhere else'),
          ),
        ),
      const Divider(height: 32),
      ListTile(contentPadding: EdgeInsets.zero, leading: const Icon(Icons.download_outlined), title: const Text('Download my data'), subtitle: const Text('Your details, ideas, scripts, receipts and messages in one file.'), onTap: _export),
      ListTile(contentPadding: EdgeInsets.zero, leading: Icon(Icons.delete_forever_outlined, color: t.colorScheme.error), title: Text('Delete account', style: TextStyle(color: t.colorScheme.error)), onTap: _delete),
    ]);
  }
}

class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});
  @override
  Widget build(BuildContext context) => _Loaded(
        title: 'Notifications',
        load: (c) {
          final s = Scope.read(c).saas!;
          return s.api.account(s.token!);
        },
        builder: (context, a, replace) {
          final notify = a['notify'] as Json;
          Future<void> set(String key, bool on) async {
            final state = Scope.read(context), s = state.saas!;
            await _try(context, () async {
              final next = await s.api.updateAccount(s.token!, {key: on});
              state.setAccount(next);
              replace(next);
            });
          }

          return Column(children: [
            SwitchListTile(title: const Text('When a video is ready or fails'), subtitle: const Text('An email, so you can close the page while we work.'), value: notify['video'] == true, onChanged: (v) => set('notifyVideo', v)),
            SwitchListTile(title: const Text('When my plan is nearly used up'), value: notify['usage'] == true, onChanged: (v) => set('notifyUsage', v)),
            const ListTile(title: Text('Receipts, sign-in and security emails'), subtitle: Text('Always sent.')),
          ]);
        },
      );
}

class StorageScreen extends StatelessWidget {
  const StorageScreen({super.key});
  static String size(num bytes) => bytes >= 1048576 ? '${(bytes / 1048576).round()} MB' : '${(bytes / 1024).ceil()} KB';
  @override
  Widget build(BuildContext context) => _Loaded(
        title: 'Storage',
        load: (c) {
          final s = Scope.read(c).saas!;
          return s.api.storage(s.token!);
        },
        builder: (context, d, replace) {
          final used = d['used'] as num, limit = d['limit'] as num;
          final days = Scope.of(context).account?['videoDays'];
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            UsageBar(label: 'Storage', text: '${size(used)} of ${size(limit)} used', used: limit == 0 ? 0 : used / limit),
            if (days != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Finished videos are kept for $days days. Download the ones you want to keep.')),
            const SizedBox(height: 14),
            PagedList(
              items: 'videos',
              hint: 'Search your videos…',
              empty: 'Nothing is stored yet.',
              load: (page, search, _) {
                final s = Scope.read(context).saas!;
                return s.api.storage(s.token!, page: page, search: search);
              },
              item: (context, v) => ListTile(
                contentPadding: EdgeInsets.zero,
                title: Text('${v['title']}', maxLines: 2, overflow: TextOverflow.ellipsis),
                subtitle: Text(size(v['bytes'] as num)),
                trailing: const Icon(Icons.chevron_right),
                onTap: () async {
                  final state = Scope.read(context);
                  Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const ProjectScreen()));
                  await state.open('${v['slug']}');
                },
              ),
            ),
          ]);
        },
      );
}

/// Questions sent to us and the answers, in one place.
class HelpScreen extends StatefulWidget {
  const HelpScreen({super.key});
  @override
  State<HelpScreen> createState() => _HelpScreenState();
}

class _HelpScreenState extends State<HelpScreen> {
  int sent = 0;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Help')),
      body: ListView(padding: const EdgeInsets.only(bottom: 40), children: [
        Constrained(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            FilledButton.icon(
              onPressed: () async {
                await contactSupport(context);
                if (mounted) setState(() => sent++); // read the list again
              },
              icon: const Icon(Icons.support_agent),
              label: const Text('Contact support'),
            ),
            const SizedBox(height: 14),
            PagedList(
              key: ValueKey(sent),
              items: 'messages',
              hint: 'Search your messages…',
              filters: const [('', 'All'), ('waiting', 'Waiting for us'), ('answered', 'Answered')],
              empty: 'No messages yet. Ask us anything about your videos, your plan or your AI.',
              load: (page, search, filter) {
                final s = Scope.read(context).saas!;
                return s.api.messages(s.token!, page: page, search: search, state: filter);
              },
              item: (context, m) => Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('You, ${dayOf(m['sent'])}', style: t.textTheme.labelMedium),
                    Text('${m['text']}'),
                    const Divider(height: 20),
                    if ('${m['answer'] ?? ''}'.isEmpty)
                      Text('Not answered yet. We also reply by email.', style: t.textTheme.bodySmall)
                    else ...[
                      Text(m['new'] == true ? 'Our answer (new)' : 'Our answer', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w800, color: t.colorScheme.primary)),
                      Text('${m['answer']}'),
                    ],
                  ]),
                ),
              ),
            ),
          ]),
        ),
      ]),
    );
  }
}
