import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';

/// "Use ours" beside "use your own": what we offer, what is left, and a guided way to get a key.
class ConnectAi extends StatefulWidget {
  const ConnectAi({super.key, required this.account, required this.onSaved});
  final Json account;
  final ValueChanged<Json> onSaved;
  @override
  State<ConnectAi> createState() => _ConnectAiState();
}

class _ConnectAiState extends State<ConnectAi> {
  late bool own = _ai['mode'] == 'own';
  late String provider = '${_ai['provider'] ?? _providers.first['id']}';
  final key = TextEditingController(), model = TextEditingController();
  bool busy = false;
  String? error;

  Json get _ai => widget.account['ai'] as Json;
  List<Json> get _providers => (_ai['providers'] as List).cast<Json>();

  @override
  void initState() {
    super.initState();
    model.text = '${_ai['model'] ?? ''}';
  }

  @override
  void dispose() {
    key.dispose();
    model.dispose();
    super.dispose();
  }

  Future<void> _save(String mode) async {
    final s = Scope.read(context).saas!;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final account = mode == 'ours'
          ? await s.api.saveAi(s.token!, mode: 'ours')
          : await s.api.saveAi(s.token!, mode: 'own', provider: provider, apiKey: key.text.trim(), model: model.text.trim());
      key.clear();
      widget.onSaved(account);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final offer = _ai['offer'] as Json;
    final used = (_ai['used'] as num).toInt(), allowance = (_ai['allowance'] as num).toInt();
    final left = allowance > used ? allowance - used : 0;
    final p = _providers.firstWhere((x) => x['id'] == provider, orElse: () => _providers.first);
    final steps = (p['steps'] as List).cast<String>();
    final connected = _ai['mode'] == 'own' && _ai['hasKey'] == true && _ai['provider'] == provider;

    Widget choice(bool value, String title, String text) => Card(
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: own == value ? t.colorScheme.primary : t.colorScheme.outlineVariant, width: own == value ? 2 : 1)),
          child: ListTile(
            leading: Icon(own == value ? Icons.radio_button_checked : Icons.radio_button_off, color: own == value ? t.colorScheme.primary : null),
            title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
            subtitle: Text(text),
            onTap: () => setState(() => own = value),
          ),
        );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        choice(false, '${offer['title']}', '${offer['text']}\n${allowance == 0 ? 0 : (left * 100 / allowance).round()}% of this month\'s free allowance is left.'),
        choice(true, 'Use your own AI account', 'No monthly limit from us. The AI company bills you for what you use.'),
        const SizedBox(height: 8),
        if (!own)
          FilledButton(onPressed: busy ? null : () => _save('ours'), child: const Text('Use this'))
        else ...[
          SegmentedButton<String>(
            segments: [for (final x in _providers) ButtonSegment(value: '${x['id']}', label: Text(x['id'] == 'anthropic' ? 'Claude' : x['id'] == 'openai' ? 'ChatGPT' : 'Gemini'))],
            selected: {provider},
            onSelectionChanged: (v) => setState(() {
              provider = v.first;
              error = null;
            }),
          ),
          const SizedBox(height: 10),
          Text('A key is like a password that lets this app use your ${p['label']} account. It is separate from a Claude or ChatGPT chat subscription.', style: t.textTheme.bodySmall),
          const SizedBox(height: 10),
          FilledButton.tonalIcon(onPressed: () => launchUrl(Uri.parse('${p['keyUrl']}'), mode: LaunchMode.externalApplication), icon: const Icon(Icons.open_in_new), label: const Text('1. Get your key')),
          for (var i = 0; i < steps.length; i++)
            ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: CircleAvatar(radius: 11, child: Text('${i + 1}', style: const TextStyle(fontSize: 11))), title: Text(steps[i])),
          TextField(controller: key, obscureText: true, decoration: InputDecoration(labelText: '2. Paste your key here', helperText: connected ? 'A key is saved. Paste a new one to replace it.' : 'Stored encrypted. It is never shown again.')),
          ExpansionTile(
            tilePadding: EdgeInsets.zero,
            title: const Text('Choose a model (optional)'),
            children: [TextField(controller: model, decoration: InputDecoration(labelText: 'Model', hintText: '${p['defaultModel']}'))],
          ),
          FilledButton(onPressed: busy ? null : () => _save('own'), child: Text(busy ? 'Checking your key' : '3. Check and save')),
        ],
        if (error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(error!, style: TextStyle(color: t.colorScheme.error))),
      ],
    );
  }
}
