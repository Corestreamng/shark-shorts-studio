import 'dart:io';
import 'package:http/http.dart' as http;
import 'sample_player_video.dart';
import 'video_opener_io.dart';

/// Desktop-safe audio sample player:
/// Uses [VideoSampleAudioPlayer] on macOS/Android/iOS, and native process playback on Linux/Windows
/// where `package:video_player` has no desktop plugin (`UnimplementedError: init()`).
class SampleAudioPlayer {
  VideoSampleAudioPlayer? _video;
  Process? _proc;
  File? _tempFile;

  /// True only when the in-app player is not available: then a system sound player is used.
  static bool get _isLinuxOrWindows => desktopVideoUnsupported;

  bool get canReplay => _isLinuxOrWindows ? _tempFile != null : (_video?.canReplay ?? false);

  Future<void> playUrl(String url) async {
    if (!_isLinuxOrWindows) {
      _video ??= VideoSampleAudioPlayer();
      await _video!.playUrl(url);
      return;
    }

    await _stopProcess();
    final resp = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 20));
    if (resp.statusCode >= 400) {
      throw Exception('Server returned ${resp.statusCode} while fetching audio');
    }

    final path = Uri.parse(url).path.toLowerCase();
    final ext = path.endsWith('.mp3') ? 'mp3' : 'wav';
    await _deleteTemp();
    final out = File('${Directory.systemTemp.path}${Platform.pathSeparator}shark_sample_${DateTime.now().millisecondsSinceEpoch}.$ext');
    await out.writeAsBytes(resp.bodyBytes, flush: true);
    _tempFile = out;
    await _playFile(out);
  }

  Future<void> replay() async {
    if (!_isLinuxOrWindows) {
      await _video?.replay();
      return;
    }
    final f = _tempFile;
    if (f == null || !f.existsSync()) return;
    await _stopProcess();
    await _playFile(f);
  }

  Future<void> _playFile(File file) async {
    if (Platform.isLinux) {
      final wav = await _ensureWavIfNeeded(file, forceFor: false);
      final candidates = <(String, List<String>)>[
        ('pw-play', [file.path]),
        ('paplay', [file.path]),
        ('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'quiet', file.path]),
        ('mpv', ['--no-video', '--really-quiet', file.path]),
        ('gst-play-1.0', ['--no-interactive', '--quiet', file.path]),
      ];
      for (final (bin, args) in candidates) {
        final exe = _findExe(bin);
        if (exe != null) {
          _proc = await Process.start(exe, args);
          return;
        }
      }
      final aplay = _findExe('aplay');
      if (aplay != null) {
        final playWav = wav ?? await _ensureWavIfNeeded(file, forceFor: true);
        if (playWav != null) {
          _proc = await Process.start(aplay, ['-q', playWav.path]);
          return;
        }
      }
      throw Exception('No desktop audio player found (install pipewire/pulseaudio/alsa-utils or ffplay).');
    }

    if (Platform.isWindows) {
      final ffplay = _findExe('ffplay.exe') ?? _findExe('ffplay');
      if (ffplay != null) {
        _proc = await Process.start(ffplay, ['-nodisp', '-autoexit', '-loglevel', 'quiet', file.path]);
        return;
      }
      final playWav = await _ensureWavIfNeeded(file, forceFor: true);
      if (playWav != null) {
        final escaped = playWav.path.replaceAll("'", "''");
        _proc = await Process.start('powershell', ['-NoProfile', '-NonInteractive', '-Command', "(New-Object Media.SoundPlayer '$escaped').PlaySync()"]);
        return;
      }
      throw Exception('No Windows WAV player available.');
    }
  }

  Future<File?> _ensureWavIfNeeded(File file, {required bool forceFor}) async {
    if (file.path.toLowerCase().endsWith('.wav')) return file;
    if (!forceFor) return null;
    final ffmpeg = _findExe(Platform.isWindows ? 'ffmpeg.exe' : 'ffmpeg');
    if (ffmpeg == null) return null;
    final wav = File('${file.path}.wav');
    final r = await Process.run(ffmpeg, ['-y', '-loglevel', 'error', '-i', file.path, wav.path]);
    return r.exitCode == 0 && wav.existsSync() ? wav : null;
  }

  String? _findExe(String name) {
    final sep = Platform.isWindows ? ';' : ':';
    final pathDirs = (Platform.environment['PATH'] ?? '').split(sep).where((d) => d.isNotEmpty);
    final dirs = <String>[
      ...pathDirs,
      ...?_bundledBinDirs(),
    ];
    for (final dir in dirs) {
      final f = File('$dir${Platform.pathSeparator}$name');
      if (f.existsSync()) return f.path;
    }
    return null;
  }

  List<String>? _bundledBinDirs() {
    final rt = Platform.environment['SHARK_SHORTS_STUDIO_RUNTIME'];
    if (rt != null && rt.isNotEmpty) {
      return [
        '$rt${Platform.pathSeparator}ffmpeg${Platform.pathSeparator}bin',
        '$rt${Platform.pathSeparator}ffmpeg',
      ];
    }
    final appDir = File(Platform.resolvedExecutable).parent.path;
    return [
      '$appDir${Platform.pathSeparator}runtime${Platform.pathSeparator}ffmpeg${Platform.pathSeparator}bin',
      '$appDir${Platform.pathSeparator}runtime${Platform.pathSeparator}ffmpeg',
    ];
  }

  Future<void> _stopProcess() async {
    final p = _proc;
    _proc = null;
    if (p != null) {
      p.kill();
    }
  }

  Future<void> _deleteTemp() async {
    final f = _tempFile;
    _tempFile = null;
    if (f != null) {
      try { if (f.existsSync()) await f.delete(); } catch (_) {}
      final wav = File('${f.path}.wav');
      try { if (wav.existsSync()) await wav.delete(); } catch (_) {}
    }
  }

  Future<void> dispose() async {
    await _video?.dispose();
    _video = null;
    await _stopProcess();
    await _deleteTemp();
  }
}
