import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/paged_list.dart';
import 'connect_ai.dart';
import 'switch_screen.dart';

/// Stores do not let an app send people to another way of paying, so the phone app shows the plan and no prices.
/// Tests set it to see the other side.
@visibleForTesting
bool? sellsHere;
bool get canBuyHere => sellsHere ?? kIsWeb;

const _months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
String dayOf(dynamic iso) {
  final d = DateTime.tryParse('$iso')?.toLocal();
  return d == null ? '' : '${d.day} ${_months[d.month - 1]}';
}

String lengthOf(num seconds) => seconds < 60 ? '$seconds seconds' : '${seconds % 60 == 0 ? seconds ~/ 60 : (seconds / 60).toStringAsFixed(1)} ${seconds == 60 ? 'minute' : 'minutes'}';

/// "3 of 5 videos left", or null when the plan has no limit.
String? videosLeftText(Json plan) {
  final v = plan['videos'] as Json;
  if (v['limit'] == null) return null;
  final left = (v['left'] as num).toInt(), extra = (v['extra'] as num? ?? 0).toInt();
  return '$left ${left == 1 ? 'video' : 'videos'} left this month${extra > 0 ? ', $extra of them extra' : ''}';
}

/// What the person has, what is left of it, and how to get more.
class PlanScreen extends StatefulWidget {
  const PlanScreen({super.key, this.want, this.per, this.currency});
  /// A plan chosen on the website before signing in.
  final String? want, per, currency;
  @override
  State<PlanScreen> createState() => _PlanScreenState();
}

class _PlanScreenState extends State<PlanScreen> {
  Json? account, shop;
  String? error, currency;
  bool wantHandled = false;
  late bool yearly = widget.per == 'year';
  bool busy = false;
  final coupon = TextEditingController();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    coupon.dispose();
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
      });
      // A plan for the other AI, chosen on the website: that is a change of AI, so it goes the way every change does.
      final wanted = _plans.where((x) => x['code'] == widget.want).firstOrNull;
      final other = '${wanted?['family'] ?? ''}';
      if (!wantHandled && wanted != null && other != '${a['ai']['mode']}') {
        wantHandled = true;
        if (await openSwitch(context, other, want: widget.want, per: widget.per, currency: widget.currency) == true && mounted) await _load();
      }
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  List<Json> get _plans => ((shop?['plans'] as List?) ?? const []).cast<Json>();
  List<Json> get _packs => ((shop?['packs'] as List?) ?? const []).cast<Json>();

  Future<void> _do(Future<void> Function() work) async {
    setState(() => busy = true);
    try {
      await work();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _buy(Json what) => _do(() async {
        final s = Scope.read(context).saas!;
        final r = await s.api.checkout(s.token!, {...what, 'currency': currency, if (coupon.text.trim().isNotEmpty && what['plan'] != null) 'coupon': coupon.text.trim()});
        if (r['url'] != null) {
          await launchUrl(Uri.parse('${r['url']}'), webOnlyWindowName: '_self');
        } else if (mounted) {
          toast(context, '${r['message'] ?? 'Done'}');
          await _load();
        }
      });

  Future<void> _cancel(Json plan) async {
    final sub = plan['subscription'] as Json;
    final sure = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Cancel your plan?'),
        content: Text('You keep ${plan['plan']['name']} until ${dayOf(sub['endsAt'])} and will not be charged again. After that you are on the free plan. Your videos stay.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep my plan')),
          FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Cancel plan')),
        ],
      ),
    );
    if (sure == true && mounted) await _change((s, t) => s.cancelPlan(t), 'Your plan ends on ${dayOf(sub['endsAt'])}');
  }

  Future<void> _change(Future<Json> Function(dynamic api, String token) call, String done) => _do(() async {
        final state = Scope.read(context), s = state.saas!;
        final a = await call(s.api, s.token!);
        state.setAccount(a);
        if (!mounted) return;
        setState(() => account = a);
        toast(context, done);
      });

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final a = account;
    return Scaffold(
      appBar: AppBar(title: const Text('AI and plan')),
      body: a == null
          ? Center(
              child: error == null
                  ? const CircularProgressIndicator()
                  : Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, textAlign: TextAlign.center), const SizedBox(height: 12), FilledButton(onPressed: _load, child: const Text('Try again'))]),
            )
          : ListView(padding: const EdgeInsets.only(bottom: 40), children: [
              Constrained(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  _now(t, a['plan'] as Json),
                  const SizedBox(height: 10),
                  _ai(t, a),
                  if (canBuyHere) ..._shop(t, a) else ...[
                    const SizedBox(height: 14),
                    Text('Plans cannot be bought or changed in this app. A plan on your account works here too.', style: t.textTheme.bodyMedium),
                  ],
                  ..._receipts(t, ((a['billing']?['receipts'] as List?) ?? const []).cast<Json>()),
                ]),
              ),
            ]),
    );
  }

  Widget _now(ThemeData t, Json p) {
    final sub = p['subscription'] as Json?;
    final videos = p['videos'] as Json;
    final ai = p['aiPercent'] as num?;
    final limit = videos['limit'] as num?;
    final status = switch (sub?['status']) {
      null => 'Free. It never turns into a paid plan by itself.',
      'past_due' => canBuyHere ? 'We could not charge your card. Choose your plan again below to pay with another card. We also try again by ourselves for a few days.' : 'The last payment did not go through.',
      _ when sub!['cancelAtEnd'] == true => 'Ends on ${dayOf(sub['endsAt'])}. You will not be charged again.',
      _ when sub['next'] != null => 'Changes to ${sub['next']} on ${dayOf(sub['endsAt'])}.',
      _ when sub['renews'] == true => '${sub['price']} ${sub['period'] == 'year' ? 'a year' : 'a month'}. Renews on ${dayOf(sub['endsAt'])}.',
      _ => 'Paid until ${dayOf(sub['endsAt'])}. It does not renew by itself.',
    };
    // Amounts belong to the shop side, which the phone app does not have.
    final shown = !canBuyHere && sub?['renews'] == true ? 'Renews on ${dayOf(sub!['endsAt'])}.' : status;
    return Section(
      title: '${p['plan']['name']}',
      help: shown,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (limit != null) ...[
          UsageBar(label: 'Videos', text: videosLeftText(p)!, used: limit == 0 ? 1 : (videos['used'] as num) / limit),
          const SizedBox(height: 12),
        ],
        if (ai != null) ...[
          UsageBar(label: 'AI writing', text: '${100 - ai}% left this month${p['aiExtra'] == true ? ', and you have extra' : ''}', used: ai / 100),
          const SizedBox(height: 12),
        ],
        Text(
          [
            if (limit != null || ai != null) 'You get more on ${dayOf(p['resetsAt'])}.',
            'Videos up to ${lengthOf(p['maxSeconds'] as num)}, kept for ${p['videoDays']} days.',
            if (p['watermark'] == true) 'Videos carry our small mark.',
          ].join(' '),
          style: t.textTheme.bodySmall,
        ),
        if (canBuyHere && sub != null) ...[
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerLeft,
            child: sub['cancelAtEnd'] == true || sub['next'] != null
                ? FilledButton.tonal(onPressed: busy ? null : () => _change((s, k) => s.resumePlan(k), 'Your plan will renew'), child: const Text('Keep my plan'))
                : TextButton(onPressed: busy ? null : () => _cancel(p), child: const Text('Cancel plan')),
          ),
        ],
      ]),
    );
  }

  Future<void> _switch(String to) async {
    if (await openSwitch(context, to) == true && mounted) await _load();
  }

  Future<void> _testKey() => _do(() async {
        final s = Scope.read(context).saas!;
        try {
          await s.api.saveAi(s.token!, mode: 'test');
          if (mounted) toast(context, 'Your key works.');
        } finally {
          await _load();
        }
      });

  /// Which AI writes, how it is doing, and the one way to change it.
  Widget _ai(ThemeData t, Json a) {
    final ai = a['ai'] as Json;
    final own = ai['mode'] == 'own';
    final waiting = a['switching'] as Json?;
    final problem = ai['keyError'] as String?;
    return Section(
      title: !own ? 'Our AI' : ai['provider'] == null ? 'Your own AI' : 'Your own AI: ${aiCompany(ai['provider'])}',
      help: own ? 'Your AI company bills you for the writing. We set no limit on it.' : 'Nothing to set up. The writing is included in your plan.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (own && problem != null)
          Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Your key needs attention. $problem', style: TextStyle(color: t.colorScheme.error, fontWeight: FontWeight.w700)))
        else if (own && ai['keyCheckedAt'] != null)
          Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Your key worked on ${dayOf(ai['keyCheckedAt'])}.')),
        if (waiting != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('You move to ${waiting['to'] == 'own' ? 'your own AI' : 'our AI'} on ${dayOf(waiting['date'])}.')),
        Wrap(spacing: 8, runSpacing: 8, children: [
          if (own) ...[
            FilledButton.tonal(onPressed: busy ? null : _testKey, child: const Text('Test my key')),
            OutlinedButton(
              onPressed: busy
                  ? null
                  : () async {
                      await Navigator.push(context, MaterialPageRoute<bool>(builder: (_) => AiKeyScreen(account: a)));
                      if (mounted) await _load();
                    },
              child: Text(problem == null ? 'Change key' : 'Fix my key'),
            ),
          ],
          if (waiting == null) OutlinedButton(onPressed: busy ? null : () => _switch(own ? 'ours' : 'own'), child: Text(own ? 'Change to our AI' : 'Change to your own AI')),
        ]),
      ]),
    );
  }

  List<Widget> _shop(ThemeData t, Json a) {
    final paid = _plans.where((p) => p['free'] != true).toList();
    if (currency == null || paid.isEmpty) {
      return [const SizedBox(height: 14), Text('Paid plans are not open yet. We will email you when they are.', style: t.textTheme.bodyMedium)];
    }
    // Only the plans for the AI in use: moving to the other one is the separate, explained step above.
    final shownFamily = '${a['ai']['mode']}';
    final currencies = ((shop!['currencies'] as List)).cast<String>();
    final hasYear = paid.any((p) => (p['prices'] as Map)['year']?[currency] != null);
    final current = a['plan'] as Json;
    final period = yearly && hasYear ? 'year' : 'month';
    final plans = paid.where((p) => p['family'] == shownFamily && (p['prices'] as Map)[period]?[currency] != null).toList();
    return [
      const SizedBox(height: 22),
      Text(current['subscription'] == null ? 'Get more' : 'Change your plan', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 10),
      Wrap(spacing: 10, runSpacing: 10, children: [
        if (hasYear)
          SegmentedButton<bool>(
            segments: const [ButtonSegment(value: false, label: Text('Monthly')), ButtonSegment(value: true, label: Text('Yearly'))],
            selected: {yearly},
            onSelectionChanged: (v) => setState(() => yearly = v.first),
          ),
        if (currencies.length > 1)
          SegmentedButton<String>(
            segments: [for (final c in currencies) ButtonSegment(value: c, label: Text(c == 'NGN' ? 'Naira' : c == 'USD' ? 'Dollars' : c))],
            selected: {currency!},
            onSelectionChanged: (v) => setState(() => currency = v.first),
          ),
      ]),
      const SizedBox(height: 10),
      if (plans.isEmpty) const Text('No plan here with that choice. Try another currency or period.'),
      for (final p in plans) _offer(t, p, period, current),
      if (plans.isNotEmpty) ...[
        TextField(controller: coupon, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Discount code (optional)')),
        const SizedBox(height: 6),
        Text('Renews by itself until you cancel, which you can do here at any time.', style: t.textTheme.bodySmall),
      ],
      if (_packs.any((p) => (p['prices'] as Map)[currency] != null)) ...[
        const SizedBox(height: 22),
        Text('Need a little more this month?', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
        Text('Pay once. What you do not use stays for later.', style: t.textTheme.bodySmall),
        const SizedBox(height: 6),
        for (final p in _packs)
          if ((p['prices'] as Map)[currency] != null)
            Card(
              child: ListTile(
                title: Text('${p['name']} for ${p['prices'][currency]['text']}'),
                subtitle: Text([if ((p['videos'] as num) > 0) '${p['videos']} videos', if ((p['tokens'] as num) > 0) 'more AI writing'].join(' and ')),
                trailing: FilledButton.tonal(onPressed: busy ? null : () => _buy({'pack': p['id']}), child: const Text('Buy')),
              ),
            ),
      ],
    ];
  }

  Widget _offer(ThemeData t, Json p, String period, Json current) {
    final sub = current['subscription'] as Json?;
    final mine = sub != null && current['plan']['code'] == p['code'] && sub['period'] == period && sub['status'] == 'active';
    final wanted = widget.want == p['code'];
    final facts = [
      p['videos'] == null ? 'Videos without a monthly limit' : '${p['videos']} videos a month',
      'Up to ${lengthOf(p['maxSeconds'] as num)} each',
      p['watermark'] == true ? 'With our small mark' : 'Without our mark',
      if (p['priority'] == true) 'Made before others in line',
    ];
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: wanted ? t.colorScheme.primary : t.colorScheme.outlineVariant, width: wanted ? 2 : 1)),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('${p['name']}', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          Text('${p['prices'][period][currency]['text']} ${period == 'year' ? 'a year' : 'a month'}', style: t.textTheme.titleLarge),
          if ('${p['blurb'] ?? ''}'.isNotEmpty) Text('${p['blurb']}', style: t.textTheme.bodySmall),
          const SizedBox(height: 8),
          for (final f in facts) Padding(padding: const EdgeInsets.only(bottom: 3), child: Row(children: [Icon(Icons.check, size: 16, color: t.colorScheme.primary), const SizedBox(width: 8), Expanded(child: Text(f))])),
          const SizedBox(height: 10),
          if (mine)
            const Pill('Your plan', icon: Icons.check)
          else
            FilledButton(onPressed: busy ? null : () => _buy({'plan': p['code'], 'period': period}), child: Text('Choose ${p['name']}')),
        ]),
      ),
    );
  }

  List<Widget> _receipts(ThemeData t, List<Json> list) => [
        if (list.isNotEmpty) ...[
          const SizedBox(height: 22),
          Text('Receipts', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
          for (final r in list.take(3)) receiptTile(r),
          if (list.length > 3)
            Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const ReceiptsScreen())), child: const Text('All receipts'))),
        ],
      ];
}

Widget receiptTile(Json r) => ListTile(
      contentPadding: EdgeInsets.zero,
      title: Text('${r['item']}'),
      subtitle: Text('${dayOf(r['date'])}, ${r['amount']}${r['status'] == 'Paid' ? '' : ', ${r['status']}'}'),
      trailing: TextButton(onPressed: () => launchUrl(Uri.parse('${r['url']}'), mode: LaunchMode.externalApplication), child: const Text('Open')),
    );

class ReceiptsScreen extends StatelessWidget {
  const ReceiptsScreen({super.key});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Receipts')),
        body: ListView(padding: const EdgeInsets.only(bottom: 40), children: [
          Constrained(
            child: PagedList(
              items: 'receipts',
              hint: 'Search by plan or reference…',
              empty: 'No receipts yet.',
              load: (page, search, _) {
                final s = Scope.read(context).saas!;
                return s.api.receipts(s.token!, page: page, search: search);
              },
              item: (context, r) => receiptTile(r),
            ),
          ),
        ]),
      );
}

class UsageBar extends StatelessWidget {
  const UsageBar({super.key, required this.label, required this.text, required this.used});
  final String label, text;
  final num used;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final v = used.clamp(0, 1).toDouble();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, style: t.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)),
      const SizedBox(height: 4),
      ClipRRect(borderRadius: BorderRadius.circular(99), child: LinearProgressIndicator(value: v, minHeight: 8, color: v >= .8 ? Palette.warn : null)),
      const SizedBox(height: 4),
      Text(text, style: t.textTheme.bodySmall),
    ]);
  }
}

/// On the home page: what is left, before it runs out.
class PlanStrip extends StatelessWidget {
  const PlanStrip({super.key});
  @override
  Widget build(BuildContext context) {
    final plan = Scope.of(context).account?['plan'] as Json?;
    if (plan == null) return const SizedBox.shrink();
    final ai = plan['aiPercent'] as num?;
    final bits = [?videosLeftText(plan), if (ai != null && ai >= 50) '${100 - ai}% of AI writing left'];
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Card(
        child: ListTile(
          leading: const Icon(Icons.confirmation_number_outlined),
          title: Text('${plan['plan']['name']}'),
          subtitle: Text(bits.isEmpty ? 'No monthly limit' : bits.join('. ')),
          trailing: canBuyHere && plan['plan']['free'] == true ? const Text('Get more') : const Icon(Icons.chevron_right),
          onTap: () => openPlan(context),
        ),
      ),
    );
  }
}

Future<void> openPlan(BuildContext context, {String? want, String? per, String? currency}) =>
    Navigator.push(context, MaterialPageRoute<void>(builder: (_) => PlanScreen(want: want, per: per, currency: currency)));
