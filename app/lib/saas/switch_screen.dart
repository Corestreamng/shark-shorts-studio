import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import 'connect_ai.dart';
import 'plan_screen.dart';

/// Moving between our AI and your own: choose the plan, connect the key if needed, read what happens, confirm.
/// The service writes the sentences, so the website, the phone app and the emails say the same thing.
class SwitchScreen extends StatefulWidget {
  const SwitchScreen({super.key, required this.to, this.want, this.per, this.currency});
  final String to;
  final String? want, per, currency;
  @override
  State<SwitchScreen> createState() => _SwitchScreenState();
}

class _SwitchScreenState extends State<SwitchScreen> {
  Json? account, shop, quote;
  String? error, quoteError, currency;
  String plan = ''; // empty: the free plan
  late bool yearly = widget.per == 'year';
  AiKeyController? key;
  bool busy = false;
  int asked = 0;

  String get period => yearly ? 'year' : 'month';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    key?.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final state = Scope.read(context), s = state.saas!;
    setState(() => error = null);
    try {
      final a = await s.api.account(s.token!);
      final p = canBuyHere ? await s.api.plans() : <String, dynamic>{};
      if (!mounted) return;
      state.setAccount(a);
      setState(() {
        account = a;
        shop = p;
        final open = ((p['currencies'] as List?) ?? const []).cast<String>();
        final first = widget.currency ?? '${a['billing']?['currency'] ?? ''}';
        currency = open.contains(first) ? first : open.firstOrNull;
        if (widget.to == 'own') key ??= AiKeyController(a['ai'] as Json);
        if (_offers.any((x) => x['code'] == widget.want)) plan = widget.want!;
      });
      await _quote();
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  /// Paid plans of the AI being moved to. The phone app sells nothing, so it offers only Free.
  List<Json> get _offers => [
        for (final p in ((shop?['plans'] as List?) ?? const []).cast<Json>())
          if (p['family'] == widget.to && p['free'] != true && (p['prices'] as Map)[period]?[currency] != null) p,
      ];

  Map<String, String> get _choice => {'to': widget.to, if (plan.isNotEmpty) ...{'plan': plan, 'period': period}, 'currency': ?currency};

  Future<void> _quote() async {
    final s = Scope.read(context).saas!;
    final mine = ++asked;
    setState(() {
      quote = null;
      quoteError = null;
    });
    try {
      final q = await s.api.switchQuote(s.token!, _choice);
      if (mounted && mine == asked) setState(() => quote = q);
    } on ApiException catch (e) {
      if (mounted && mine == asked) setState(() => quoteError = e.message);
    }
  }

  Future<void> _confirm() async {
    final state = Scope.read(context), s = state.saas!;
    final typed = key?.key.text.trim() ?? '';
    if (quote!['needsKey'] == true && typed.isEmpty) return toast(context, 'Paste your key first.', error: true);
    setState(() => busy = true);
    try {
      final r = await s.api.switchAi(s.token!, {..._choice, if (typed.isNotEmpty) ...key!.values});
      if (r['url'] != null) {
        await launchUrl(Uri.parse('${r['url']}'), webOnlyWindowName: '_self');
        return;
      }
      final a = await s.api.account(s.token!);
      if (!mounted) return;
      state.setAccount(a);
      toast(context, '${r['message'] ?? 'Done'}');
      Navigator.pop(context, true);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  void _pick(VoidCallback change) {
    setState(() {
      change();
      if (plan.isNotEmpty && !_offers.any((p) => p['code'] == plan)) plan = '';
    });
    _quote();
  }

  Widget _option(ThemeData t, String code, String title, String text) => Card(
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: plan == code ? t.colorScheme.primary : t.colorScheme.outlineVariant, width: plan == code ? 2 : 1)),
        child: ListTile(
          leading: Icon(plan == code ? Icons.radio_button_checked : Icons.radio_button_off, color: plan == code ? t.colorScheme.primary : null),
          title: Text(title, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text(text),
          onTap: busy ? null : () => _pick(() => plan = code),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final a = account;
    final title = widget.to == 'own' ? 'Use your own AI' : 'Use our AI';
    return Scaffold(
      appBar: AppBar(title: Text(title)),
      body: a == null
          ? Center(
              child: error == null
                  ? const CircularProgressIndicator()
                  : Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, textAlign: TextAlign.center), const SizedBox(height: 12), FilledButton(onPressed: _load, child: const Text('Try again'))]),
            )
          : ListView(padding: const EdgeInsets.only(bottom: 40), children: [Constrained(child: _body(t, a))]),
    );
  }

  Widget _body(ThemeData t, Json a) {
    final paid = (a['plan'] as Json)['subscription'] != null;
    if (!canBuyHere && paid) {
      return Text('Your plan and AI cannot be changed in this app.', style: t.textTheme.titleMedium);
    }
    final currencies = ((shop?['currencies'] as List?) ?? const []).cast<String>();
    final all = ((shop?['plans'] as List?) ?? const []).cast<Json>().where((p) => p['family'] == widget.to && p['free'] != true);
    final hasYear = all.any((p) => (p['prices'] as Map)['year']?[currency] != null);
    final q = quote;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(widget.to == 'own' ? 'You connect your own AI account and pay that company for the writing.' : 'The AI writing is included. Nothing to set up.', style: t.textTheme.titleMedium),
      const SizedBox(height: 14),
      Text('Choose your plan', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 8),
      Wrap(spacing: 10, runSpacing: 10, children: [
        if (hasYear)
          SegmentedButton<bool>(
            segments: const [ButtonSegment(value: false, label: Text('Monthly')), ButtonSegment(value: true, label: Text('Yearly'))],
            selected: {yearly},
            onSelectionChanged: (v) => _pick(() => yearly = v.first),
          ),
        if (currencies.length > 1 && all.isNotEmpty)
          SegmentedButton<String>(
            segments: [for (final c in currencies) ButtonSegment(value: c, label: Text(c == 'NGN' ? 'Naira' : c == 'USD' ? 'Dollars' : c))],
            selected: {currency!},
            onSelectionChanged: (v) => _pick(() => currency = v.first),
          ),
      ]),
      const SizedBox(height: 8),
      _option(t, '', 'Free', 'Nothing to pay.'),
      for (final p in _offers)
        _option(t, '${p['code']}', '${p['name']}, ${p['prices'][period][currency]['text']} ${yearly ? 'a year' : 'a month'}',
            '${p['videos'] == null ? 'No monthly video limit' : '${p['videos']} videos a month'}, up to ${lengthOf(p['maxSeconds'] as num)} each'),
      if (widget.to == 'own') ...[
        const SizedBox(height: 18),
        Text('Your AI key', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 8),
        AiKeyFields(ai: a['ai'] as Json, controller: key!),
      ],
      const SizedBox(height: 22),
      if (quoteError != null) Text(quoteError!, style: TextStyle(color: t.colorScheme.error)),
      if (q == null && quoteError == null) const Center(child: CircularProgressIndicator()),
      if (q != null) ...[
        Section(
          title: 'What happens',
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final line in (q['points'] as List).cast<String>())
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Icon(Icons.arrow_right, size: 20, color: t.colorScheme.primary),
                  const SizedBox(width: 6),
                  Expanded(child: Text(line)),
                ]),
              ),
          ]),
        ),
        const SizedBox(height: 14),
        FilledButton(onPressed: busy ? null : _confirm, child: Text(busy ? 'One moment…' : '${q['button']}')),
        const SizedBox(height: 6),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Keep things as they are')),
      ],
    ]);
  }
}

Future<bool?> openSwitch(BuildContext context, String to, {String? want, String? per, String? currency}) =>
    Navigator.push(context, MaterialPageRoute<bool>(builder: (_) => SwitchScreen(to: to, want: want, per: per, currency: currency)));
