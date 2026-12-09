import 'dart:io';
import 'package:http/http.dart' as http;

bool get desktopVideoUnsupported => Platform.isLinux || Platform.isWindows;

Future<void> openDesktopVideo(String url) async {
  final resp = await http.get(Uri.parse(url)).timeout(const Duration(seconds: 60));
  if (resp.statusCode >= 400) {
    throw Exception('Server returned ${resp.statusCode} while downloading video');
  }
  final out = File('${Directory.systemTemp.path}${Platform.pathSeparator}shark_preview_${DateTime.now().millisecondsSinceEpoch}.mp4');
  await out.writeAsBytes(resp.bodyBytes, flush: true);

  if (Platform.isLinux) {
    await Process.start('xdg-open', [out.path], mode: ProcessStartMode.detached);
    return;
  }
  if (Platform.isWindows) {
    await Process.start('cmd', ['/c', 'start', '', out.path], mode: ProcessStartMode.detached);
  }
}
