import 'dart:ui' show AppExitResponse;
import 'package:flutter/material.dart';
import 'state.dart';
import 'screens/connect_screen.dart';
import 'screens/home_screen.dart';

void main() => runApp(const StudioApp());

/// Gives every widget access to [AppState] and rebuilds when it changes.
class Scope extends InheritedNotifier<AppState> {
  const Scope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<Scope>()!.notifier!;
  static AppState read(BuildContext c) => (c.getInheritedWidgetOfExactType<Scope>()!).notifier!;
}

class StudioApp extends StatefulWidget {
  const StudioApp({super.key});
  @override
  State<StudioApp> createState() => _StudioAppState();
}

class _StudioAppState extends State<StudioApp> {
  final state = AppState();
  bool ready = false;
  late final AppLifecycleListener _lifecycle;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(
      onExitRequested: () async {
        await state.stopEngine();
        return AppExitResponse.exit;
      },
    );
    state.restore().whenComplete(() => setState(() => ready = true));
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    state.dispose();
    super.dispose();
  }

  ThemeData _theme(Brightness b) {
    final cs = ColorScheme.fromSeed(seedColor: const Color(0xFF6C4DFF), brightness: b);
    return ThemeData(
      colorScheme: cs,
      fontFamily: 'Roboto',
      useMaterial3: true,
      visualDensity: VisualDensity.adaptivePlatformDensity,
      cardTheme: CardThemeData(
        elevation: 0,
        color: cs.surfaceContainerLow,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: cs.outlineVariant.withValues(alpha: .5))),
        margin: EdgeInsets.zero,
      ),
      inputDecorationTheme: InputDecorationTheme(border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)), isDense: true),
      filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(minimumSize: const Size(0, 48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
      outlinedButtonTheme: OutlinedButtonThemeData(style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)))),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scope(
      state: state,
      child: MaterialApp(
        title: 'Shark Shorts Studio',
        debugShowCheckedModeBanner: false,
        theme: _theme(Brightness.light),
        darkTheme: _theme(Brightness.dark),
        home: !ready
            ? Scaffold(
                body: Center(
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    ClipRRect(borderRadius: BorderRadius.circular(14), child: Image.asset('assets/brand/logo.png', width: 56, height: 56)),
                    const SizedBox(height: 16),
                    const CircularProgressIndicator(),
                    const SizedBox(height: 12),
                    Text(state.canStartLocalEngine ? 'Starting built-in studio engine…' : 'Connecting…'),
                  ]),
                ),
              )
            : Builder(builder: (c) => Scope.of(c).connected ? const HomeScreen() : const ConnectScreen()),
      ),
    );
  }
}
