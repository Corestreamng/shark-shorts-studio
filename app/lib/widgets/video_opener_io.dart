import 'dart:io';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;

bool get desktopVideoUnsupported => Platform.isLinux || Platform.isWindows;

Future<void> _openFile(String path) async {
  if (Platform.isLinux) {
    await Process.start('xdg-open', [path], mode: ProcessStartMode.detached);
    return;
  }
  if (Platform.isMacOS) {
    await Process.start('open', [path], mode: ProcessStartMode.detached);
    return;
  }
  if (Platform.isWindows) {
    await Process.start('cmd', ['/c', 'start', '', path], mode: ProcessStartMode.detached);
  }
}

String _tempPath() {
  // Keep temp directory clean by removing older shark preview copies.
  try {
    final now = DateTime.now();
    for (final e in Directory.systemTemp.listSync()) {
      if (e is File && e.uri.pathSegments.last.startsWith('shark_preview_')) {
        final age = now.difference(e.statSync().modified);
        if (age.inMinutes > 10) e.deleteSync();
      }
    }
  } catch (_) {}
  return '${Directory.systemTemp.path}${Platform.pathSeparator}shark_preview_${DateTime.now().millisecondsSinceEpoch}.mp4';
}

Future<void> openDesktopVideo(String url) async {
  final resp = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 60));
  if (resp.statusCode >= 400) {
    throw Exception('Server returned ${resp.statusCode} while downloading video');
  }
  final out = File(_tempPath());
  await out.writeAsBytes(resp.bodyBytes, flush: true);
  await _openFile(out.path);
}

/// Open a clip that ships inside the app (style previews) with the system player.
Future<void> openDesktopVideoAsset(String asset) async {
  final data = await rootBundle.load(asset);
  final out = File(_tempPath());
  await out.writeAsBytes(data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes), flush: true);
  await _openFile(out.path);
}

Future<bool> openExternalUrl(String url) async {
  try {
    if (Platform.isLinux) {
      await Process.start('xdg-open', [url], mode: ProcessStartMode.detached);
      return true;
    }
    if (Platform.isMacOS) {
      await Process.start('open', [url], mode: ProcessStartMode.detached);
      return true;
    }
    if (Platform.isWindows) {
      await Process.start('cmd', ['/c', 'start', '', url], mode: ProcessStartMode.detached);
      return true;
    }
  } catch (_) {}
  return false;
}
