import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../api.dart' show explainedInDialog;
import '../theme.dart';

const kMaxContent = 920.0;

class Palette {
  static const ok = Color(0xFF31D095);
  static const warn = Color(0xFFF5A623);
  static const bad = Color(0xFFF05A67);
  static const seafoam = Color(0xFF5FE3D2);
  static const teal = Color(0xFF0E5B66);
}

class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.color, this.icon, this.solid = false});
  final String label;
  final Color? color;
  final IconData? icon;
  final bool solid;

  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: solid ? c : c.withValues(alpha: .13),
        borderRadius: BorderRadius.circular(99),
        border: Border.all(color: c.withValues(alpha: solid ? .9 : .36)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13.5, color: solid ? const Color(0xFF041C22) : c),
            const SizedBox(width: 5),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                color: solid ? const Color(0xFF041C22) : c,
                fontSize: 12,
                fontWeight: FontWeight.w600,
                fontFeatures: const [FontFeature.tabularFigures()],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Branded AppBar title with the Shark Shorts Studio squircle mark.
class StudioBrandTitle extends StatelessWidget {
  const StudioBrandTitle({super.key, this.subtitle});
  final String? subtitle;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        const BrandMark(size: 30),
        const SizedBox(width: 10),
        Flexible(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Shark Shorts Studio', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800, letterSpacing: -0.2)),
              if (subtitle != null)
                Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            ],
          ),
        ),
      ],
    );
  }
}

/// Compact 5-stage progress strip for project cards (Script -> Voice -> Pics -> Video -> QA).
class PipelineDots extends StatelessWidget {
  const PipelineDots({
    super.key,
    required this.hasScript,
    required this.hasVideo,
    required this.upToDate,
    required this.qaPassed,
  });

  final bool hasScript;
  final bool hasVideo;
  final bool upToDate;
  final dynamic qaPassed;

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    final stages = <(String, Color?)>[
      ('Script', hasScript ? tk.ok : null),
      ('Voice', hasScript && (hasVideo || upToDate) ? tk.ok : (hasScript ? tk.warn : null)),
      ('Pics', hasScript && (hasVideo || upToDate) ? tk.ok : (hasScript ? tk.warn : null)),
      ('Video', hasVideo ? (upToDate ? tk.ok : tk.warn) : null),
      ('QA', qaPassed == true ? (upToDate ? tk.ok : tk.warn) : (qaPassed == false ? tk.bad : null)),
    ];
    return Row(
      children: [
        for (var i = 0; i < stages.length; i++) ...[
          Expanded(
            child: Tooltip(
              message: stages[i].$1,
              child: Container(
                height: 5,
                decoration: BoxDecoration(
                  color: stages[i].$2 ?? tk.border.withValues(alpha: .7),
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
          ),
          if (i < stages.length - 1) const SizedBox(width: 4),
        ],
      ],
    );
  }
}

/// Card with a title, seafoam accent bar, optional help text and optional trailing widget.
class Section extends StatelessWidget {
  const Section({super.key, required this.title, this.help, this.trailing, required this.child});
  final String title;
  final String? help;
  final Widget? trailing;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 3.5,
                  height: 18,
                  margin: const EdgeInsets.only(right: 10),
                  decoration: BoxDecoration(color: tk.seafoam, borderRadius: BorderRadius.circular(99)),
                ),
                Expanded(child: Text(title, style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
                ?trailing,
              ],
            ),
            if (help != null) ...[
              const SizedBox(height: 6),
              Text(help!, style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            ],
            const SizedBox(height: 14),
            child,
          ],
        ),
      ),
    );
  }
}

/// Centers content with a max width so wide screens stay readable.
class Constrained extends StatelessWidget {
  const Constrained({super.key, required this.child, this.pad = const EdgeInsets.all(16)});
  final Widget child;
  final EdgeInsets pad;

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: kMaxContent), child: Padding(padding: pad, child: child)),
      );
}

class LogPanel extends StatelessWidget {
  const LogPanel(this.lines, {super.key, this.height = 180, this.title, this.error, this.onDismiss});
  final List<String> lines;
  final double height;
  final String? title;
  final String? error;
  final VoidCallback? onDismiss;

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    final cs = Theme.of(context).colorScheme;
    final shown = lines.where((l) => l.trim().isNotEmpty).toList();
    final copyPayload = [if (error != null && error!.trim().isNotEmpty) 'ERROR: ${error!.trim()}', ...shown].join('\n');
    final hasError = error != null && error!.trim().isNotEmpty;

    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: hasError ? Palette.bad.withValues(alpha: .65) : tk.border),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: BoxDecoration(
              color: hasError ? Palette.bad.withValues(alpha: .12) : tk.trench.withValues(alpha: .6),
              borderRadius: const BorderRadius.vertical(top: Radius.circular(11)),
              border: Border(bottom: BorderSide(color: hasError ? Palette.bad.withValues(alpha: .35) : tk.border)),
            ),
            child: Row(
              children: [
                Icon(hasError ? Icons.error_outline : Icons.terminal, size: 15, color: hasError ? Palette.bad : tk.seafoam),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    title ?? (hasError ? 'Job error & logs' : 'Logs'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: hasError ? Palette.bad : cs.onSurface),
                  ),
                ),
                TextButton.icon(
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    minimumSize: Size.zero,
                    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  ),
                  onPressed: copyPayload.isEmpty ? null : () => copyText(context, copyPayload, hasError ? 'Copied error & logs' : 'Copied logs'),
                  icon: const Icon(Icons.copy, size: 14),
                  label: Text(hasError ? 'Copy error' : 'Copy', style: const TextStyle(fontSize: 12)),
                ),
                if (onDismiss != null) ...[
                  const SizedBox(width: 4),
                  IconButton(
                    tooltip: 'Dismiss',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints.tightFor(width: 26, height: 26),
                    iconSize: 16,
                    onPressed: onDismiss,
                    icon: const Icon(Icons.close),
                  ),
                ],
              ],
            ),
          ),
          if (hasError)
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: SelectableText(
                error!,
                style: const TextStyle(fontFamily: 'monospace', fontSize: 12.5, fontWeight: FontWeight.w700, color: Palette.bad),
              ),
            ),
          SizedBox(
            height: height,
            width: double.infinity,
            child: SelectionArea(
              child: ListView.builder(
                padding: const EdgeInsets.all(12),
                reverse: true,
                itemCount: shown.length,
                itemBuilder: (_, i) {
                  final l = shown[shown.length - 1 - i];
                  final bad = l.startsWith('!') || l.startsWith('✗');
                  final ok = l.startsWith('✓') || l.startsWith('▶');
                  return Text(
                    l,
                    style: TextStyle(
                      fontFamily: 'monospace',
                      fontSize: 12,
                      height: 1.45,
                      color: bad ? Palette.bad : (ok ? tk.seafoam : cs.onSurface),
                    ),
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}

void toast(BuildContext c, String msg, {bool error = false}) {
  if (error && msg == explainedInDialog) {
    explainedInDialog = null;
    return;
  }
  ScaffoldMessenger.of(c)
    ..clearSnackBars()
    ..showSnackBar(SnackBar(
      content: Text(msg),
      behavior: SnackBarBehavior.floating,
      backgroundColor: error ? Palette.bad : null,
      duration: Duration(seconds: error ? 6 : 3),
    ));
}

Future<void> copyText(BuildContext c, String text, [String what = 'Copied']) async {
  await Clipboard.setData(ClipboardData(text: text));
  if (c.mounted) toast(c, what);
}

Future<T?> showSheet<T>(BuildContext c, Widget Function(BuildContext) b) => showModalBottomSheet<T>(
      context: c,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      constraints: const BoxConstraints(maxWidth: 720),
      builder: b,
    );

/// The number people see for a scene: its position, not its internal id (ids keep their value when scenes are added).
String sceneNo(dynamic script, Object? id) {
  final i = (((script as Map?)?['scenes'] as List?) ?? const []).indexWhere((x) => x['id'] == id);
  return i < 0 ? '$id' : '${i + 1}';
}

String formatIdOf(dynamic raw) => raw is Map ? '${raw['id'] ?? ''}' : '${raw ?? ''}';

String prettyFormat(String id) => switch (id) {
      'howto' => 'How-to',
      'explainer' => 'Explainer',
      'stickman-doc' => 'Stickman documentary',
      'animated-story' => 'Animated story',
      'mythic' => 'Mythic legend',
      'drama' => 'Short drama',
      _ => id,
    };

IconData formatIcon(String id) => switch (id) {
      'howto' => Icons.lightbulb_outline,
      'explainer' => Icons.science_outlined,
      'stickman-doc' => Icons.accessibility_new,
      'animated-story' => Icons.auto_stories_outlined,
      'mythic' => Icons.castle_outlined,
      'drama' => Icons.theater_comedy_outlined,
      _ => Icons.movie_outlined,
    };

Color formatTint(String id) => switch (id) {
      'howto' => const Color(0xFF31D095),
      'explainer' => const Color(0xFF5FE3D2),
      'stickman-doc' => const Color(0xFF6AB7FF),
      'animated-story' => const Color(0xFFB388FF),
      'mythic' => const Color(0xFFF5A623),
      'drama' => const Color(0xFFF05A67),
      _ => const Color(0xFF5FE3D2),
    };
