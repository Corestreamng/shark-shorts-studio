import 'dart:math' as math;
import 'package:flutter/material.dart';

/// Abyssal Studio design tokens inspired by `branding/logo.svg`:
/// deep abyssal navy -> shark teal, electric seafoam wave highlights, glacial fin white.
@immutable
class AbyssalTokens extends ThemeExtension<AbyssalTokens> {
  const AbyssalTokens({
    required this.base,
    required this.trench,
    required this.reef,
    required this.teal,
    required this.seafoam,
    required this.fin,
    required this.border,
    required this.heroStart,
    required this.heroEnd,
    required this.ok,
    required this.warn,
    required this.bad,
    required this.isDark,
  });

  final Color base;
  final Color trench;
  final Color reef;
  final Color teal;
  final Color seafoam;
  final Color fin;
  final Color border;
  final Color heroStart;
  final Color heroEnd;
  final Color ok;
  final Color warn;
  final Color bad;
  final bool isDark;

  static const dark = AbyssalTokens(
    base: Color(0xFF07111E),
    trench: Color(0xFF0B1A2B),
    reef: Color(0xFF10263B),
    teal: Color(0xFF0E5B66),
    seafoam: Color(0xFF5FE3D2),
    fin: Color(0xFFBFEEE8),
    border: Color(0xFF1A3A52),
    heroStart: Color(0xFF0A1626),
    heroEnd: Color(0xFF0E5B66),
    ok: Color(0xFF31D095),
    warn: Color(0xFFF5A623),
    bad: Color(0xFFF05A67),
    isDark: true,
  );

  static const light = AbyssalTokens(
    base: Color(0xFFF2F8F8),
    trench: Color(0xFFFFFFFF),
    reef: Color(0xFFE6F2F3),
    teal: Color(0xFF0E5B66),
    seafoam: Color(0xFF0B7A88),
    fin: Color(0xFF0A1626),
    border: Color(0xFFC7DFDF),
    heroStart: Color(0xFF0A1626),
    heroEnd: Color(0xFF0E5B66),
    ok: Color(0xFF159B69),
    warn: Color(0xFFD18207),
    bad: Color(0xFFD03846),
    isDark: false,
  );

  static AbyssalTokens of(BuildContext context) {
    final ext = Theme.of(context).extension<AbyssalTokens>();
    if (ext != null) return ext;
    return Theme.of(context).brightness == Brightness.dark ? dark : light;
  }

  @override
  AbyssalTokens copyWith({
    Color? base,
    Color? trench,
    Color? reef,
    Color? teal,
    Color? seafoam,
    Color? fin,
    Color? border,
    Color? heroStart,
    Color? heroEnd,
    Color? ok,
    Color? warn,
    Color? bad,
    bool? isDark,
  }) =>
      AbyssalTokens(
        base: base ?? this.base,
        trench: trench ?? this.trench,
        reef: reef ?? this.reef,
        teal: teal ?? this.teal,
        seafoam: seafoam ?? this.seafoam,
        fin: fin ?? this.fin,
        border: border ?? this.border,
        heroStart: heroStart ?? this.heroStart,
        heroEnd: heroEnd ?? this.heroEnd,
        ok: ok ?? this.ok,
        warn: warn ?? this.warn,
        bad: bad ?? this.bad,
        isDark: isDark ?? this.isDark,
      );

  @override
  AbyssalTokens lerp(ThemeExtension<AbyssalTokens>? other, double t) {
    if (other is! AbyssalTokens) return this;
    return AbyssalTokens(
      base: Color.lerp(base, other.base, t)!,
      trench: Color.lerp(trench, other.trench, t)!,
      reef: Color.lerp(reef, other.reef, t)!,
      teal: Color.lerp(teal, other.teal, t)!,
      seafoam: Color.lerp(seafoam, other.seafoam, t)!,
      fin: Color.lerp(fin, other.fin, t)!,
      border: Color.lerp(border, other.border, t)!,
      heroStart: Color.lerp(heroStart, other.heroStart, t)!,
      heroEnd: Color.lerp(heroEnd, other.heroEnd, t)!,
      ok: Color.lerp(ok, other.ok, t)!,
      warn: Color.lerp(warn, other.warn, t)!,
      bad: Color.lerp(bad, other.bad, t)!,
      isDark: t < 0.5 ? isDark : other.isDark,
    );
  }
}

/// Builds the light and dark Material 3 themes anchored on the Shark Shorts Studio brand.
class AbyssalTheme {
  static ThemeData build(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    final tk = dark ? AbyssalTokens.dark : AbyssalTokens.light;
    final cs = dark
        ? ColorScheme(
            brightness: Brightness.dark,
            primary: tk.seafoam,
            onPrimary: const Color(0xFF042229),
            primaryContainer: tk.teal,
            onPrimaryContainer: tk.fin,
            secondary: const Color(0xFF7AD8CC),
            onSecondary: const Color(0xFF06252B),
            secondaryContainer: const Color(0xFF14384C),
            onSecondaryContainer: tk.fin,
            tertiary: tk.fin,
            onTertiary: const Color(0xFF061B26),
            tertiaryContainer: const Color(0xFF123244),
            onTertiaryContainer: tk.fin,
            error: tk.bad,
            onError: Colors.white,
            errorContainer: tk.bad.withValues(alpha: .2),
            onErrorContainer: const Color(0xFFFFDADF),
            surface: tk.base,
            onSurface: const Color(0xFFEAF7F6),
            onSurfaceVariant: const Color(0xFF96B8C2),
            surfaceContainerLowest: const Color(0xFF050C14),
            surfaceContainerLow: tk.trench,
            surfaceContainer: tk.trench,
            surfaceContainerHigh: tk.reef,
            surfaceContainerHighest: const Color(0xFF16324B),
            outline: const Color(0xFF3E6379),
            outlineVariant: tk.border,
          )
        : ColorScheme(
            brightness: Brightness.light,
            primary: tk.seafoam,
            onPrimary: Colors.white,
            primaryContainer: const Color(0xFFD3F4F0),
            onPrimaryContainer: const Color(0xFF072B33),
            secondary: tk.teal,
            onSecondary: Colors.white,
            secondaryContainer: const Color(0xFFE1F2F2),
            onSecondaryContainer: const Color(0xFF0A2A34),
            tertiary: const Color(0xFF147480),
            onTertiary: Colors.white,
            tertiaryContainer: const Color(0xFFD9EFF2),
            onTertiaryContainer: const Color(0xFF08232B),
            error: tk.bad,
            onError: Colors.white,
            errorContainer: tk.bad.withValues(alpha: .14),
            onErrorContainer: const Color(0xFF5D0F18),
            surface: tk.base,
            onSurface: const Color(0xFF0A1626),
            onSurfaceVariant: const Color(0xFF476673),
            surfaceContainerLowest: Colors.white,
            surfaceContainerLow: tk.trench,
            surfaceContainer: const Color(0xFFF7FBFB),
            surfaceContainerHigh: tk.reef,
            surfaceContainerHighest: const Color(0xFFD9EAEB),
            outline: const Color(0xFF7AA1AD),
            outlineVariant: tk.border,
          );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: cs,
      scaffoldBackgroundColor: tk.base,
      fontFamily: 'Roboto',
      visualDensity: VisualDensity.adaptivePlatformDensity,
      extensions: [tk],
      appBarTheme: AppBarTheme(
        backgroundColor: tk.base,
        foregroundColor: cs.onSurface,
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        shape: Border(bottom: BorderSide(color: tk.border.withValues(alpha: .85))),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: tk.trench,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: tk.border),
        ),
        margin: EdgeInsets.zero,
      ),
      dividerTheme: DividerThemeData(color: tk.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: tk.reef.withValues(alpha: dark ? .75 : .65),
        isDense: true,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: tk.border)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: tk.border)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: tk.seafoam, width: 1.6)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(0, 46),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontWeight: FontWeight.w700),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(0, 46),
          side: BorderSide(color: tk.border),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          textStyle: const TextStyle(fontWeight: FontWeight.w600),
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: tk.seafoam,
        foregroundColor: dark ? const Color(0xFF042229) : Colors.white,
        elevation: 2,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: tk.trench,
        indicatorColor: tk.teal.withValues(alpha: dark ? .55 : .18),
        surfaceTintColor: Colors.transparent,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final sel = states.contains(WidgetState.selected);
          return TextStyle(
            fontSize: 11.5,
            fontWeight: sel ? FontWeight.w700 : FontWeight.w500,
            color: sel ? (dark ? tk.seafoam : tk.teal) : cs.onSurfaceVariant,
          );
        }),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: tk.reef,
        selectedColor: tk.teal.withValues(alpha: dark ? .55 : .18),
        side: BorderSide(color: tk.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: tk.trench,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20), side: BorderSide(color: tk.border)),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: tk.trench,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: const BorderRadius.vertical(top: Radius.circular(22)), side: BorderSide(color: tk.border)),
      ),
      snackBarTheme: SnackBarThemeData(
        backgroundColor: dark ? tk.reef : const Color(0xFF0A1626),
        contentTextStyle: const TextStyle(color: Colors.white, fontWeight: FontWeight.w500),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: BorderSide(color: tk.border)),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(
        color: tk.seafoam,
        linearTrackColor: tk.seafoam.withValues(alpha: .16),
      ),
      sliderTheme: SliderThemeData(
        activeTrackColor: tk.seafoam,
        thumbColor: tk.seafoam,
        inactiveTrackColor: tk.border,
        overlayColor: tk.seafoam.withValues(alpha: .16),
      ),
    );
  }
}

/// Three concentric quadratic seafoam wave strokes directly echoing `branding/logo.svg`.
class WavePainter extends CustomPainter {
  const WavePainter({
    this.color = const Color(0xFF5FE3D2),
    this.phase = 0,
    this.finGhost = false,
  });

  final Color color;
  final double phase;
  final bool finGhost;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    if (finGhost) {
      // Subtle translucent dorsal fin silhouette on the far right, echoing logo.svg geometry.
      final finPaint = Paint()
        ..shader = LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [color.withValues(alpha: .12), color.withValues(alpha: .02)],
        ).createShader(Rect.fromLTWH(w * .62, 0, w * .38, h));
      final fin = Path()
        ..moveTo(w * .74, h * .84)
        ..quadraticBezierTo(w * .79, h * .34, w * .93, h * .08)
        ..quadraticBezierTo(w * .89, h * .46, w * .96, h * .82)
        ..close();
      canvas.drawPath(fin, finPaint);
    }

    final lines = [
      (0.76, 1.00, 2.2),
      (0.84, 0.45, 1.8),
      (0.92, 0.22, 1.4),
    ];
    for (var i = 0; i < lines.length; i++) {
      final (yFrac, alpha, stroke) = lines[i];
      final dy = math.sin(phase * math.pi * 2 + i * 0.9) * 3.0;
      final y = h * yFrac + dy;
      final amp = h * 0.14;
      final p = Paint()
        ..color = color.withValues(alpha: alpha)
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke
        ..strokeCap = StrokeCap.round;
      final path = Path()
        ..moveTo(-12, y)
        ..quadraticBezierTo(w * 0.25, y - amp, w * 0.50, y)
        ..quadraticBezierTo(w * 0.75, y + amp, w + 12, y - amp * 0.35);
      canvas.drawPath(path, p);
    }
  }

  @override
  bool shouldRepaint(WavePainter oldDelegate) =>
      oldDelegate.color != color || oldDelegate.phase != phase || oldDelegate.finGhost != finGhost;
}

/// Deep abyssal-to-teal card/banner backed by three seafoam wave horizons.
class WaveBanner extends StatelessWidget {
  const WaveBanner({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.radius = 16,
    this.finGhost = true,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double radius;
  final bool finGhost;

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(radius),
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [tk.heroStart, tk.heroEnd],
        ),
        border: Border.all(color: const Color(0xFF5FE3D2).withValues(alpha: .32)),
        boxShadow: [
          BoxShadow(
            color: const Color(0xFF04101B).withValues(alpha: tk.isDark ? .45 : .14),
            blurRadius: 20,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(radius - 1),
        child: Stack(
          children: [
            Positioned.fill(
              child: CustomPaint(
                painter: WavePainter(color: const Color(0xFF5FE3D2), finGhost: finGhost),
              ),
            ),
            Padding(padding: padding, child: child),
          ],
        ),
      ),
    );
  }
}

/// Animated dorsal-fin + triple-wave loader used during startup and active engine renders.
class SharkLoader extends StatefulWidget {
  const SharkLoader({super.key, this.size = 68});
  final double size;

  @override
  State<SharkLoader> createState() => _SharkLoaderState();
}

class _SharkLoaderState extends State<SharkLoader> with SingleTickerProviderStateMixin {
  late final AnimationController _ctrl;

  @override
  void initState() {
    super.initState();
    _ctrl = AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))..repeat();
  }

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: widget.size,
      height: widget.size,
      child: AnimatedBuilder(
        animation: _ctrl,
        builder: (context, _) {
          final bob = math.sin(_ctrl.value * math.pi * 2) * 2.5;
          return Transform.translate(
            offset: Offset(0, bob),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(widget.size * 0.22),
              child: Stack(
                fit: StackFit.expand,
                children: [
                  Image.asset('assets/brand/logo.png', fit: BoxFit.cover),
                  CustomPaint(painter: WavePainter(color: const Color(0xFF5FE3D2), phase: _ctrl.value)),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

/// Squircle shark mark paired with clean app title or custom spacing.
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 30});
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.24),
        border: Border.all(color: const Color(0xFF5FE3D2).withValues(alpha: .4)),
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(size * 0.22),
        child: Image.asset('assets/brand/logo.png', width: size, height: size, fit: BoxFit.cover),
      ),
    );
  }
}

/// Circular telemetry score gauge for the 100-point script quality review.
class ScoreGauge extends StatelessWidget {
  const ScoreGauge({super.key, required this.score, required this.color, this.size = 76});
  final int score;
  final Color color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    final progress = (score.clamp(0, 100)) / 100.0;
    return SizedBox(
      width: size,
      height: size,
      child: CustomPaint(
        painter: _ScoreRingPainter(progress: progress, color: color, track: tk.border),
        child: Center(
          child: Text(
            '$score',
            style: TextStyle(
              fontSize: size * 0.34,
              fontWeight: FontWeight.w800,
              color: color,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
        ),
      ),
    );
  }
}

class _ScoreRingPainter extends CustomPainter {
  const _ScoreRingPainter({required this.progress, required this.color, required this.track});
  final double progress;
  final Color color;
  final Color track;

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - 8) / 2;
    const stroke = 6.5;
    final bg = Paint()
      ..color = track.withValues(alpha: .7)
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    final fg = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round;
    canvas.drawCircle(center, radius, bg);
    canvas.drawArc(
      Rect.fromCircle(center: center, radius: radius),
      -math.pi / 2,
      math.pi * 2 * progress,
      false,
      fg,
    );
  }

  @override
  bool shouldRepaint(_ScoreRingPainter oldDelegate) =>
      oldDelegate.progress != progress || oldDelegate.color != color || oldDelegate.track != track;
}

TextStyle tabularStyle(TextStyle? base) => (base ?? const TextStyle()).copyWith(fontFeatures: const [FontFeature.tabularFigures()]);
