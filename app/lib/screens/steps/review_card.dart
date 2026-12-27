import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../theme.dart';
import '../../widgets/common.dart';
import '../sheets.dart';

const _dimLabels = {
  'hook': 'Hook',
  'causality': 'Logic',
  'specificity': 'Specific',
  'voice': 'Voice',
  'grounding_depth': 'Depth',
  'visual_storytelling': 'Visual',
  'visual': 'Visual', // reviews saved by older versions
  'pacing': 'Pacing',
  'fidelity': 'Honest',
  'format_fit': 'Format fit',
};

Color _sev(String s) => switch (s) { 'blocker' => Palette.bad, 'major' => Palette.warn, _ => Colors.blueGrey };

/// Independent 100-point review: score, 8 dimensions, and fixable issues.
class ReviewCard extends StatefulWidget {
  const ReviewCard({super.key, required this.onFix});
  final Future<void> Function(List<String> scenes, String instruction, bool allowGlobal, String title) onFix;

  @override
  State<ReviewCard> createState() => _ReviewCardState();
}

class _ReviewCardState extends State<ReviewCard> {
  bool all = false;
  final Set<int> picked = {};
  /// Issues the person chose to leave as they are (until the screen is reopened).
  final Set<int> kept = {};
  static const _first = 3;

  Future<void> Function(List<String>, String, bool, String) get onFix => widget.onFix;

  /// One edit that deals with every ticked issue.
  void _fixPicked(List<Json> issues) {
    final chosen = [for (final i in picked.toList()..sort()) if (i < issues.length) issues[i]];
    onFix(
      {for (final i in chosen) if (i['scene'] != null) '${i['scene']}'}.toList(),
      chosen.map((i) => '- ${i['scene'] == null ? 'whole script' : 'scene ${i['scene']}'} ${i['field']}: ${i['fix']}').join('\n'),
      chosen.any((i) => i['scene'] == null),
      'Fix ${chosen.length} picked issue${chosen.length == 1 ? '' : 's'}',
    );
    setState(picked.clear);
  }

  Widget _claim(ThemeData t, Json c) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(c['status'] == 'verified' ? Icons.check_circle : (c['status'] == 'false' ? Icons.cancel : (c['status'] == 'unchecked' ? Icons.hourglass_empty : Icons.help)), size: 18, color: c['status'] == 'verified' ? Palette.ok : (c['status'] == 'false' ? Palette.bad : Palette.warn)),
          const SizedBox(width: 8),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${c['text']}${'${c['basis']}'.isEmpty ? '' : ' — ${c['basis']}'}', style: t.textTheme.bodySmall),
            for (final u in ((c['sources'] as List?) ?? []).take(2)) SelectableText('$u', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.primary)),
          ])),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final r = s.review;

    if (r == null) {
      return Section(
        title: 'Quality review',
        help: 'A second AI that did not write the script scores it on hook, logic, specificity, voice, visuals, pacing, honesty and format fit — and lists exactly what to fix.',
        child: Wrap(spacing: 10, runSpacing: 10, children: [
          FilledButton.icon(onPressed: s.busy ? null : () => runStage(context, 'review'), icon: const Icon(Icons.fact_check_outlined), label: const Text('Review my script')),
          if (s.proMode) OutlinedButton.icon(onPressed: s.busy ? null : () => runStage(context, 'variants', n: 3), icon: const Icon(Icons.auto_awesome_motion), label: const Text('Try 3 versions')),
        ]),
      );
    }

    final fresh = r['fresh'] == true;
    final total = r['total'] as int;
    final pass = r['verdict'] == 'PASS';
    final color = pass ? Palette.ok : (total >= 60 ? Palette.warn : Palette.bad);
    final scores = r['scores'] as Json;
    final issues = (r['issues'] as List).cast<Json>();
    final fix = r['fix'] as Json;
    final facts = s.project?['facts'] as Json?;
    final claims = facts != null
        ? ((facts['items'] as List?) ?? []).cast<Json>().where((c) => c['status'] != 'none').toList()
        : ((r['claims'] as List?) ?? []).cast<Json>().where((c) => c['status'] != 'fiction' && c['status'] != 'internal').toList();
    final overfit = ((r['overfit'] as List?) ?? []).cast<Json>();

    return Section(
      title: 'Quality review',
      help: fresh ? '${s.proMode ? 'Judged by ${r['provider']}. ' : ''}You see every change before it is saved.' : 'The script changed since this review. Run it again to refresh.',
      trailing: fresh ? Pill(pass ? 'ready' : 'could be better', color: color) : const Pill('out of date', color: Palette.warn, icon: Icons.sync_problem),
      child: Opacity(
        opacity: fresh ? 1 : .55,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (s.proMode) Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ScoreGauge(score: total, color: color, size: 74),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Text('/ 100', style: t.textTheme.titleMedium?.copyWith(color: t.colorScheme.onSurfaceVariant, fontWeight: FontWeight.w700)),
                        const SizedBox(width: 8),
                        Pill(pass ? 'PASS' : 'NEEDS WORK', color: color),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text('${issues.length} suggestion${issues.length == 1 ? '' : 's'}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          if (s.proMode) LayoutBuilder(builder: (c, box) {
            final cols = box.maxWidth > 560 ? 4 : 2;
            final w = (box.maxWidth - (cols - 1) * 12) / cols;
            return Wrap(spacing: 12, runSpacing: 10, children: [
              for (final e in _dimLabels.entries) if (scores[e.key] != null) SizedBox(width: w, child: _Dim(label: e.value, score: (scores[e.key]['score'] as num).toInt(), max: (scores[e.key]['max'] as num).toInt(), evidence: '${scores[e.key]['evidence']}')),
            ]);
          }),
          if (claims.isNotEmpty && s.proMode) ...[
            const SizedBox(height: 14),
            Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [Text('Fact check', style: t.textTheme.labelLarge), r['factCheck'] == 'web' ? const Pill('checked on the web', color: Palette.ok, icon: Icons.public) : const Pill('memory only', color: Palette.warn, icon: Icons.memory), if (facts != null) Pill((facts['debt'] as num) == 0 ? 'every claim verified' : '${facts['debt']} to fix', color: (facts['debt'] as num) == 0 ? Palette.ok : Palette.bad)]),
            const SizedBox(height: 6),
            for (final c in claims.where((c) => c['status'] != 'verified')) _claim(t, c),
            if (claims.any((c) => c['status'] == 'verified'))
              ExpansionTile(
                tilePadding: EdgeInsets.zero,
                shape: const Border(),
                title: Text('${claims.where((c) => c['status'] == 'verified').length} checked and confirmed', style: t.textTheme.bodySmall),
                children: [for (final c in claims.where((c) => c['status'] == 'verified')) _claim(t, c)],
              ),
          ],
          if (overfit.isNotEmpty && s.proMode) ...[
            const SizedBox(height: 12),
            Wrap(spacing: 6, runSpacing: 4, children: [for (final o in overfit) Tooltip(message: '${o['evidence']}', child: Pill('${o['tag']}'.replaceAll('_', ' '), color: Palette.warn, icon: Icons.copy_all))]),
          ],
          if (issues.isNotEmpty) ...[
            const SizedBox(height: 16),
            for (final (n, i) in issues.indexed.where((e) => !kept.contains(e.$1)).take(all ? issues.length : _first))
              _Issue(
                i,
                script: s.project?['script'],
                picked: picked.contains(n),
                pro: s.proMode,
                onKeep: () => setState(() { kept.add(n); picked.remove(n); }),
                onPick: (on) => setState(() => on ? picked.add(n) : picked.remove(n)),
                onFix: () => onFix(i['scene'] == null ? [] : ['${i['scene']}'], '${i['fix']}', i['scene'] == null, 'Fix: ${i['field']}${i['scene'] != null ? ' · scene ${sceneNo(s.project?['script'], i['scene'])}' : ''}'),
              ),
            if (issues.length - kept.length > _first)
              TextButton(onPressed: () => setState(() => all = !all), child: Text(all ? 'Show fewer' : 'Show all ${issues.length}')),
          ],
          const SizedBox(height: 14),
          Wrap(spacing: 10, runSpacing: 10, children: [
            if (fresh && picked.isNotEmpty)
              FilledButton.icon(onPressed: s.busy ? null : () => _fixPicked(issues), icon: const Icon(Icons.checklist), label: Text('Fix ${picked.length} picked')),
            if (fresh && (fix['count'] as int) > 0)
              FilledButton.icon(
                onPressed: s.busy ? null : () => onFix(((fix['scenes'] as List?) ?? []).cast<String>(), '${fix['instruction']}', fix['allowGlobal'] == true, 'Fix ${fix['count']} review issue${fix['count'] == 1 ? '' : 's'}'),
                icon: const Icon(Icons.auto_fix_high),
                label: Text('Fix ${fix['count']} main issue${fix['count'] == 1 ? '' : 's'}'),
              ),
            if (!pass && s.proMode) Tooltip(message: 'Tries one edit at a time and keeps it only if the facts stay verified and a blind A/B judge prefers it.', child: FilledButton.tonalIcon(onPressed: s.busy ? null : () => runStage(context, 'polish', n: 4), icon: const Icon(Icons.auto_mode), label: const Text('Improve safely'))),
            OutlinedButton.icon(onPressed: s.busy ? null : () => runStage(context, 'review'), icon: const Icon(Icons.refresh), label: Text(fresh ? 'Review again' : 'Run review')),
            if (s.proMode) OutlinedButton.icon(onPressed: s.busy ? null : () => runStage(context, 'variants', n: 3), icon: const Icon(Icons.auto_awesome_motion), label: const Text('Try 3 versions')),
          ]),
        ]),
      ),
    );
  }
}

class _Dim extends StatelessWidget {
  const _Dim({required this.label, required this.score, required this.max, required this.evidence});
  final String label, evidence;
  final int score, max;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final f = score / max;
    final c = f >= .7 ? Palette.ok : (f >= .5 ? Palette.warn : Palette.bad);
    return Tooltip(
      message: evidence,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [Expanded(child: Text(label, style: t.textTheme.labelMedium)), Text('$score/$max', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant))]),
        const SizedBox(height: 4),
        ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: f, minHeight: 6, color: c, backgroundColor: c.withValues(alpha: .15))),
      ]),
    );
  }
}

/// Swap internal character ids ("lock1") for the names the person gave them.
String _named(String text, dynamic script) {
  for (final l in (((script as Map?)?['locks'] as List?) ?? const [])) {
    text = text.replaceAll('${l['id']}', '${l['label']}');
  }
  return text;
}

class _Issue extends StatelessWidget {
  const _Issue(this.i, {required this.onFix, required this.picked, required this.onPick, required this.pro, required this.onKeep, this.script});
  final bool pro;
  final VoidCallback onKeep;
  final Json i;
  final dynamic script;
  final bool picked;
  final void Function(bool) onPick;
  final VoidCallback onFix;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final c = _sev('${i['severity']}');
    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: c.withValues(alpha: .07), border: Border.all(color: c.withValues(alpha: .3)), borderRadius: BorderRadius.circular(12)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
          if (pro) Pill('${i['severity']}', color: c),
          Pill(i['scene'] == null ? 'whole script' : 'scene ${sceneNo(script, i['scene'])}', color: t.colorScheme.outline),
          if (pro) Text('${i['field']}', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ]),
        const SizedBox(height: 8),
        Text(_named('${i['fix']}', script), style: t.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
        if ('${i['impact']}'.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(_named('${i['impact']}', script), style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
        if (pro) Row(children: [
          Checkbox(value: picked, semanticLabel: 'Pick this issue', onChanged: (v) => onPick(v == true)),
          Expanded(child: Text('Pick to fix together', style: t.textTheme.bodySmall)),
        ]),
        Align(
          alignment: Alignment.centerRight,
          child: Wrap(spacing: 4, children: [
            TextButton(onPressed: onKeep, child: const Text('Keep mine')),
            TextButton.icon(onPressed: onFix, icon: const Icon(Icons.auto_fix_high, size: 16), label: const Text('Fix this')),
          ]),
        ),
      ]),
    );
  }
}

/// The ranked alternatives from "Try 3 versions".
class VersionsCard extends StatefulWidget {
  const VersionsCard({super.key});
  @override
  State<VersionsCard> createState() => _VersionsCardState();
}

class _VersionsCardState extends State<VersionsCard> {
  String? busy;
  Future<void> use(String id) async {
    final s = Scope.read(context);
    setState(() => busy = id);
    try {
      await s.flushEdits();
      await s.api!.applyVariant(s.slug!, id);
      await s.reload();
      if (mounted) toast(context, 'Now using $id. The parts that changed will be made again.');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final vs = s.variants;
    return Section(
      title: 'Other versions',
      help: 'Each was written from a different opening angle and scored blind. Using one replaces your script — the current one stays in History.',
      child: Column(children: [
        for (var n = 0; n < vs.length; n++)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(border: Border.all(color: n == 0 ? Palette.ok.withValues(alpha: .5) : t.colorScheme.outlineVariant), borderRadius: BorderRadius.circular(14)),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Column(children: [
                Text('${vs[n]['total']}', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
                Text('/100', style: t.textTheme.labelSmall),
              ]),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [Text('${vs[n]['id']}'.toUpperCase(), style: t.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w700)), if (n == 0) const Pill('top score', color: Palette.ok)]),
                const SizedBox(height: 4),
                Text('“${vs[n]['hook']}”', style: t.textTheme.bodyMedium),
                const SizedBox(height: 4),
                Text('${vs[n]['angle']}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
              ])),
              const SizedBox(width: 8),
              FilledButton.tonal(onPressed: busy != null ? null : () => use('${vs[n]['id']}'), child: busy == vs[n]['id'] ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Use')),
            ]),
          ),
      ]),
    );
  }
}

/// What the last polish run kept and rejected, and whether before-vs-after was proven better.
class PolishCard extends StatelessWidget {
  const PolishCard({super.key});
  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final p = s.project?['polish'] as Json?;
    final c = s.project?['compare'] as Json?;
    if (p == null && c == null) return const SizedBox.shrink();
    final rounds = ((p?['rounds'] as List?) ?? []).cast<Json>();
    final proof = p?['proof'] as Json?;
    String sign(num m) => m >= 0 ? '+$m' : '$m';
    Widget proofRow(String label, String decision, num margin) {
      final good = decision == 'challenger';
      final color = good ? Palette.ok : (decision == 'tie' ? Palette.warn : Palette.bad);
      return Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: color.withValues(alpha: .08), borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          Icon(good ? Icons.trending_up : (decision == 'tie' ? Icons.trending_flat : Icons.trending_down), color: color),
          const SizedBox(width: 10),
          Expanded(child: Text(label, style: t.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600))),
          Text(sign(margin), style: t.textTheme.labelLarge?.copyWith(color: color)),
        ]),
      );
    }
    return Section(
      title: 'Did it get better?',
      help: 'Judged blind: the AI sees two versions as A and B, twice with the order swapped. A split decision counts as no change.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (proof != null) ...[
          proofRow(proof['decision'] == 'challenger' ? 'Polished version beat the original in both orders' : proof['decision'] == 'tie' ? 'No clear quality difference vs the original' : 'The original was preferred', '${proof['decision']}', proof['margin'] as num),
          const SizedBox(height: 10),
        ],
        if (p != null) ...[
          Text('Fact debt ${(p['start'] as Json)['debt']} → ${(p['end'] as Json)['debt']} · ${rounds.where((r) => r['accepted'] == true).length} of ${rounds.length} edits kept', style: t.textTheme.bodySmall),
          const SizedBox(height: 6),
          for (final r in rounds)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Icon(r['accepted'] == true ? Icons.check_circle : Icons.block, size: 18, color: r['accepted'] == true ? Palette.ok : t.colorScheme.outline),
                const SizedBox(width: 8),
                Expanded(child: Text('Round ${r['round']} · ${r['strategy'] == 'ground-in-sources' ? 'grounded claims in sources' : r['strategy'] == 'remove-unverified' ? 'removed unverified lines' : 'fixed review issues'} — ${r['why']}', style: t.textTheme.bodySmall)),
              ]),
            ),
        ],
        if (c != null) ...[
          const SizedBox(height: 10),
          proofRow('Version ${c['a']} vs ${c['b']}: ${c['verdict']}', '${c['decision']}', c['margin'] as num),
        ],
      ]),
    );
  }
}
