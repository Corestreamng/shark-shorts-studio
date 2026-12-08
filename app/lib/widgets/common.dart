import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const kMaxContent = 880.0;

class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.color, this.icon});
  final String label;
  final Color? color;
  final IconData? icon;
  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.primary;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: .13), borderRadius: BorderRadius.circular(99)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: 14, color: c), const SizedBox(width: 4)],
        Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w600))),
      ]),
    );
  }
}

class Palette {
  static const ok = Color(0xFF1FA971);
  static const warn = Color(0xFFE29A1B);
  static const bad = Color(0xFFD64545);
}

/// Card with a title, optional help text and optional trailing widget.
class Section extends StatelessWidget {
  const Section({super.key, required this.title, this.help, this.trailing, required this.child});
  final String title;
  final String? help;
  final Widget? trailing;
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text(title, style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700))),
            ?trailing,
          ]),
          if (help != null) ...[
            const SizedBox(height: 4),
            Text(help!, style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          ],
          const SizedBox(height: 14),
          child,
        ]),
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
  const LogPanel(this.lines, {super.key, this.height = 180});
  final List<String> lines;
  final double height;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final shown = lines.where((l) => l.trim().isNotEmpty).toList();
    return Container(
      height: height,
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: cs.surfaceContainerHighest.withValues(alpha: .6), borderRadius: BorderRadius.circular(12)),
      child: ListView.builder(
        reverse: true,
        itemCount: shown.length,
        itemBuilder: (_, i) {
          final l = shown[shown.length - 1 - i];
          final bad = l.startsWith('!') || l.startsWith('✗');
          return Text(l, style: TextStyle(fontFamily: 'monospace', fontSize: 12, height: 1.4, color: bad ? Palette.bad : cs.onSurface));
        },
      ),
    );
  }
}

void toast(BuildContext c, String msg, {bool error = false}) {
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

String prettyFormat(String id) => switch (id) { 'howto' => 'How-to', 'explainer' => 'Explainer', 'stickman-doc' => 'Stickman documentary', 'animated-story' => 'Animated story', 'mythic' => 'Mythic legend', 'drama' => 'Short drama', _ => id };
IconData formatIcon(String id) => switch (id) { 'howto' => Icons.lightbulb_outline, 'explainer' => Icons.science_outlined, 'stickman-doc' => Icons.accessibility_new, 'animated-story' => Icons.auto_stories_outlined, 'mythic' => Icons.castle_outlined, 'drama' => Icons.theater_comedy_outlined, _ => Icons.movie_outlined };
