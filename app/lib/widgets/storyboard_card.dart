import 'package:flutter/material.dart';
import '../api.dart';
import 'common.dart';

String _time(num seconds) {
  final s = seconds.round();
  return s >= 60 ? '${s ~/ 60} min ${s % 60} s' : '$s s';
}

String _short(String text, int max) {
  final t = text.replaceAll(RegExp(r'\s+'), ' ').trim();
  return t.length <= max ? t : '${t.substring(0, max).trimRight()}…';
}

/// "Your video at a glance": every part as a card, and one bar showing how long each part runs against the best range.
/// Read-only and instant: it is computed from the script, so it updates as you edit.
class StoryboardCard extends StatelessWidget {
  const StoryboardCard({super.key, required this.scenes, required this.estimate});
  final List<Json> scenes;

  /// {perScene: [{id, seconds}], total, target: [lo, hi]} from the checklist.
  final Json estimate;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final per = ((estimate['perScene'] as List?) ?? const []).cast<Json>();
    final total = (estimate['total'] as num?)?.toDouble() ?? 0;
    final target = ((estimate['target'] as List?) ?? const [0, 0]).cast<num>();
    final fits = total >= target[0] * 0.9 && total <= target[1] * 1.1;
    final scale = [total, target[1].toDouble() * 1.15, 1.0].reduce((a, b) => a > b ? a : b);
    return Section(
      title: 'Your video at a glance',
      help: 'Each card is one part of the video. The bar shows how long each part runs.',
      trailing: Pill(fits ? 'Length is right' : total < target[0] ? 'A little short' : 'A little long', color: fits ? Palette.ok : Palette.warn),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('About ${_time(total)}. This kind of video works best at ${_time(target[0])} to ${_time(target[1])}.', style: t.textTheme.bodyMedium),
        const SizedBox(height: 10),
        Semantics(
          label: 'Length bar: about ${_time(total)}',
          child: LayoutBuilder(builder: (context, box) {
            final w = box.maxWidth;
            final loX = (w * target[0] / scale).clamp(0.0, w);
            final hiW = (w * (target[1] - target[0]) / scale).clamp(2.0, w - loX);
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(
                height: 16,
                child: Row(children: [
                  for (var i = 0; i < per.length; i++)
                    Tooltip(
                      message: 'Part ${i + 1}: ${_time((per[i]['seconds'] as num))}',
                      child: Container(
                        width: (w * ((per[i]['seconds'] as num).toDouble() / scale) - 1.5).clamp(2.0, w),
                        margin: const EdgeInsets.only(right: 1.5),
                        decoration: BoxDecoration(color: (i.isEven ? Palette.seafoam : Palette.teal).withValues(alpha: i == 0 ? 1 : .85), borderRadius: BorderRadius.circular(3)),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: 5),
              // Separate target-range track below the bar so it never overlaps the filled segments.
              SizedBox(
                height: 12,
                child: Stack(children: [
                  Positioned.fill(
                    child: Align(
                      alignment: Alignment.centerLeft,
                      child: Container(height: 2, color: t.colorScheme.outlineVariant.withValues(alpha: .55)),
                    ),
                  ),
                  Positioned(
                    left: loX,
                    width: hiW,
                    top: 1,
                    bottom: 1,
                    child: Container(
                      decoration: BoxDecoration(
                        color: Palette.ok.withValues(alpha: .22),
                        borderRadius: BorderRadius.circular(4),
                        border: Border.all(color: Palette.ok.withValues(alpha: .7)),
                      ),
                    ),
                  ),
                ]),
              ),
            ]);
          }),
        ),
        const SizedBox(height: 12),
        SizedBox(
          height: 120,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: scenes.length,
            separatorBuilder: (_, _) => const SizedBox(width: 8),
            itemBuilder: (context, i) {
              final sc = scenes[i];
              final secs = i < per.length ? (per[i]['seconds'] as num) : 0;
              return Container(
                width: 190,
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: t.colorScheme.surfaceContainerHighest.withValues(alpha: .45),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: i == 0 ? Palette.seafoam.withValues(alpha: .6) : t.colorScheme.outlineVariant),
                ),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Flexible(child: Text('${i + 1}${i == 0 ? ' · Opening' : ''}', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w800), maxLines: 1, overflow: TextOverflow.ellipsis)),
                    const SizedBox(width: 6),
                    const Spacer(),
                    Text(_time(secs), style: t.textTheme.labelSmall, maxLines: 1),
                  ]),
                  const SizedBox(height: 4),
                  Expanded(
                    child: Text(
                      _short('${sc['narration']}', 90),
                      style: t.textTheme.bodySmall,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(_short('${(sc['visual'] as Json?)?['prompt'] ?? ''}', 40), style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.outline), maxLines: 1, overflow: TextOverflow.ellipsis),
                ]),
              );
            },
          ),
        ),
      ]),
    );
  }
}
