import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;

/// Manages the bundled Node.js studio engine when running as a standalone desktop app.
class LocalEngine {
  Process? _proc;
  bool _managed = false;
  String? _lastError;
  final List<String> _logs = [];

  bool get managed => _managed;
  bool get available => isDesktop && _findEngineDir() != null;
  String? get lastError => _lastError;

  static bool get isDesktop => Platform.isLinux || Platform.isWindows || Platform.isMacOS;

  static String? _findEngineDir() {
    final env = Platform.environment['SHARK_SHORTS_STUDIO_ENGINE'];
    final sep = Platform.pathSeparator;
    final exeDir = File(Platform.resolvedExecutable).resolveSymbolicLinksSync();
    final binDir = File(exeDir).parent.path;
    final candidates = [
      if (env != null && env.isNotEmpty) env,
      '$binDir${sep}engine',
      '${Directory(binDir).parent.path}${sep}engine',
      '${Directory(binDir).parent.path}${sep}Resources${sep}engine',
    ];
    for (final c in candidates) {
      if (File('$c${sep}src${sep}server.ts').existsSync()) return c;
    }
    return null;
  }

  static String _findNode(String engineDir) {
    final sep = Platform.pathSeparator;
    final bundled = Platform.isWindows
        ? '$engineDir${sep}runtime${sep}node${sep}node.exe'
        : '$engineDir${sep}runtime${sep}node${sep}bin${sep}node';
    if (File(bundled).existsSync()) return bundled;
    return 'node';
  }

  static String _homeDir() {
    final env = Platform.environment['SHARK_SHORTS_STUDIO_HOME'];
    if (env != null && env.isNotEmpty) return env;
    final sep = Platform.pathSeparator;
    final h = Platform.environment['HOME'] ?? Platform.environment['USERPROFILE'] ?? Directory.current.path;
    if (Platform.isWindows) {
      final base = Platform.environment['LOCALAPPDATA'] ?? '$h${sep}AppData${sep}Local';
      return '$base${sep}shark-shorts-studio${sep}workspace';
    }
    if (Platform.isMacOS) {
      return '$h/Library/Application Support/shark-shorts-studio/workspace';
    }
    final base = Platform.environment['XDG_DATA_HOME'] ?? '$h/.local/share';
    return '$base/shark-shorts-studio/workspace';
  }

  static Future<int> _pickFreePort() async {
    try {
      final s = await ServerSocket.bind(InternetAddress.anyIPv4, 8787);
      await s.close();
      return 8787;
    } catch (_) {
      final s = await ServerSocket.bind(InternetAddress.anyIPv4, 0);
      final p = s.port;
      await s.close();
      return p;
    }
  }

  Future<({String url, String token})?> start() async {
    if (!isDesktop) return null;
    if (_proc != null) return null;
    final engineDir = _findEngineDir();
    if (engineDir == null) return null;

    _lastError = null;
    _logs.clear();
    final sep = Platform.pathSeparator;
    final port = await _pickFreePort();
    final home = _homeDir();
    Directory(home).createSync(recursive: true);

    final node = _findNode(engineDir);
    var exited = false;
    int? exitCode;
    try {
      _proc = await Process.start(
        node,
        ['src${sep}server.ts', '--lan'],
        workingDirectory: engineDir,
        environment: {
          'PORT': '$port',
          'SHARK_SHORTS_STUDIO_HOME': home,
          'SHARK_SHORTS_STUDIO_RUNTIME': '$engineDir${sep}runtime',
          'HYPERFRAMES_NO_TELEMETRY': '1',
        },
      );
    } catch (e) {
      _lastError = 'Could not launch built-in engine ($node): $e';
      return null;
    }

    void collect(Stream<List<int>> s) {
      s.transform(utf8.decoder).transform(const LineSplitter()).listen((l) {
        if (l.trim().isEmpty) return;
        _logs.add(l.trim());
        if (_logs.length > 30) _logs.removeAt(0);
      });
    }

    collect(_proc!.stdout);
    collect(_proc!.stderr);
    unawaited(_proc!.exitCode.then((c) {
      exited = true;
      exitCode = c;
    }));

    final tokenFile = File('$home$sep.server-token');
    final deadline = DateTime.now().add(const Duration(seconds: 20));
    final base = 'http://127.0.0.1:$port';
    while (DateTime.now().isBefore(deadline)) {
      if (exited) {
        _lastError = 'Built-in engine exited ($exitCode): ${_logs.isEmpty ? 'no output' : _logs.last}';
        _proc = null;
        return null;
      }
      if (tokenFile.existsSync()) {
        final token = tokenFile.readAsStringSync().trim();
        if (token.length >= 16) {
          try {
            final res = await http
                .get(Uri.parse('$base/api/health'), headers: {'Authorization': 'Bearer $token'})
                .timeout(const Duration(seconds: 1));
            if (res.statusCode == 200) {
              _managed = true;
              return (url: base, token: token);
            }
          } catch (_) {
            // still starting
          }
        }
      }
      await Future<void>.delayed(const Duration(milliseconds: 150));
    }

    _lastError = 'Timed out waiting for built-in engine: ${_logs.isEmpty ? 'no logs' : _logs.last}';
    await stop();
    return null;
  }

  Future<void> stop() async {
    final p = _proc;
    _proc = null;
    _managed = false;
    if (p == null) return;
    p.kill(ProcessSignal.sigterm);
    await p.exitCode.timeout(const Duration(seconds: 3), onTimeout: () {
      p.kill(ProcessSignal.sigkill);
      return -1;
    });
  }
}
