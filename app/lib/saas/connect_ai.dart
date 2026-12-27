import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';

/// The name people know each AI company's assistant by.
String aiCompany(dynamic id) => switch ('$id') { 'anthropic' => 'Claude', 'openai' => 'ChatGPT', 'gemini' => 'Gemini', _ => 'Your AI' };

/// What the person typed about their own AI, read by whoever saves it.
class AiKeyController {
  AiKeyController(Json ai)
      : provider = '${ai['provider'] ?? ((ai['providers'] as List).first as Map)['id']}',
        model = TextEditingController(text: '${ai['model'] ?? ''}');
  String provider;
  final key = TextEditingController();
  final TextEditingController model;
  Map<String, String> get values => {'provider': provider, 'apiKey': key.text.trim(), 'model': model.text.trim()};
  void dispose() {
    key.dispose();
    model.dispose();
  }
}

/// A guided way to get a key and paste it.
class AiKeyFields extends StatefulWidget {
  const AiKeyFields({super.key, required this.ai, required this.controller, this.showModel = false});
  final Json ai;
  final AiKeyController controller;
  final bool showModel;
  @override
  State<AiKeyFields> createState() => _AiKeyFieldsState();
}

class _AiKeyFieldsState extends State<AiKeyFields> {
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final c = widget.controller;
    final providers = (widget.ai['providers'] as List).cast<Json>();
    final p = providers.firstWhere((x) => x['id'] == c.provider, orElse: () => providers.first);
    final steps = (p['steps'] as List).cast<String>();
    final saved = widget.ai['hasKey'] == true && widget.ai['provider'] == c.provider;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SegmentedButton<String>(
        segments: [for (final x in providers) ButtonSegment(value: '${x['id']}', label: Text(aiCompany(x['id'])))],
        selected: {c.provider},
        onSelectionChanged: (v) => setState(() => c.provider = v.first),
      ),
      const SizedBox(height: 10),
      Text('A key is like a password that lets this app use your ${p['label']} account. It is separate from a Claude or ChatGPT chat subscription.', style: t.textTheme.bodySmall),
      const SizedBox(height: 10),
      FilledButton.tonalIcon(onPressed: () => launchUrl(Uri.parse('${p['keyUrl']}'), mode: LaunchMode.externalApplication), icon: const Icon(Icons.open_in_new), label: const Text('1. Get your key')),
      for (var i = 0; i < steps.length; i++)
        ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: CircleAvatar(radius: 11, child: Text('${i + 1}', style: const TextStyle(fontSize: 11))), title: Text(steps[i])),
      TextField(controller: c.key, obscureText: true, decoration: InputDecoration(labelText: '2. Paste your key here', helperText: saved ? 'A key is saved. Paste a new one to replace it.' : 'Stored encrypted. It is never shown again.')),
      if (widget.showModel) ...[
        const SizedBox(height: 10),
        TextField(controller: c.model, decoration: InputDecoration(labelText: 'Model (optional)', hintText: '${p['defaultModel']}')),
      ],
    ]);
  }
}

/// Change the key or the model, for someone already on their own AI.
class AiKeyScreen extends StatefulWidget {
  const AiKeyScreen({super.key, required this.account});
  final Json account;
  @override
  State<AiKeyScreen> createState() => _AiKeyScreenState();
}

class _AiKeyScreenState extends State<AiKeyScreen> {
  late final controller = AiKeyController(widget.account['ai'] as Json);
  bool busy = false;
  String? error;

  @override
  void dispose() {
    controller.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final state = Scope.read(context), s = state.saas!;
    final v = controller.values;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final a = await s.api.saveAi(s.token!, mode: 'own', provider: v['provider'], apiKey: v['apiKey'], model: v['model']);
      state.setAccount(a);
      if (!mounted) return;
      toast(context, 'Your key works and is saved.');
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Your AI key')),
      body: ListView(children: [
        Constrained(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            AiKeyFields(ai: widget.account['ai'] as Json, controller: controller, showModel: Scope.of(context).proMode),
            const SizedBox(height: 14),
            FilledButton(onPressed: busy ? null : _save, child: Text(busy ? 'Checking your key' : '3. Check and save')),
            if (error != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(error!, style: TextStyle(color: t.colorScheme.error))),
          ]),
        ),
      ]),
    );
  }
}
