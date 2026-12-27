import 'widgets/video_opener.dart';
import 'dart:ui' show AppExitResponse;
import 'package:flutter/material.dart';
import 'state.dart';
import 'theme.dart';
import 'screens/connect_screen.dart';
import 'screens/home_screen.dart';
import 'screens/setup_screen.dart';
import 'saas/account_screen.dart';
import 'saas/help.dart';
import 'version.dart';
import 'saas/welcome_screen.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  enableInAppVideo();
  runApp(const StudioApp());
}

/// Gives every widget access to [AppState] and rebuilds when it changes.
class Scope extends InheritedNotifier<AppState> {
  const Scope({super.key, required AppState state, required super.child}) : super(notifier: state);
  static AppState of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<Scope>()!.notifier!;
  static AppState? maybeOf(BuildContext c) => c.dependOnInheritedWidgetOfExactType<Scope>()?.notifier;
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

  ThemeData _theme(Brightness b) => AbyssalTheme.build(b);

  @override
  Widget build(BuildContext context) {
    return Scope(
      state: state,
      child: MaterialApp(
        title: 'Shark Shorts Studio',
        navigatorKey: appNavigator,
        debugShowCheckedModeBanner: false,
        theme: _theme(Brightness.light),
        darkTheme: _theme(Brightness.dark),
        home: !ready
            ? _SplashScreen(canStartLocalEngine: state.canStartLocalEngine)
            : Builder(builder: (c) => state.isSaas && isOlderThan('${state.saas!.content['min_app_version'] ?? ''}')
                ? const UpdateScreen()
                : Scope.of(c).connected
                ? (state.showAiSetup ? const AccountScreen(firstRun: true) : state.showSetup ? const SetupScreen() : const HomeScreen())
                : (state.isSaas ? const WelcomeScreen() : const ConnectScreen())),
      ),
    );
  }
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen({required this.canStartLocalEngine});
  final bool canStartLocalEngine;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      body: Stack(
        fit: StackFit.expand,
        children: [
          const Positioned.fill(
            child: IgnorePointer(
              child: CustomPaint(painter: WavePainter(color: Color(0xFF5FE3D2), finGhost: true)),
            ),
          ),
          Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const SharkLoader(size: 72),
                  const SizedBox(height: 18),
                  Text('Shark Shorts Studio', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 6),
                  Text(
                    canStartLocalEngine ? 'Starting built-in studio engine…' : 'Connecting…',
                    style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
