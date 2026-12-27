import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'common.dart';
import 'video_opener.dart';

/// Keep a copy of something the studio made: the browser's download on the web, a save dialog
/// everywhere else (desktop, Android and iOS).
Future<void> saveDownload(BuildContext context, String url, String name) async {
  if (kIsWeb) {
    // The server marks it as an attachment, so the browser saves it instead of showing it.
    await openExternalUrl(url);
    return;
  }
  try {
    final r = await http.get(Uri.parse(url)).timeout(const Duration(minutes: 5));
    if (r.statusCode >= 400) throw Exception('the studio answered ${r.statusCode}');
    final saved = await FilePicker.saveFile(fileName: name, bytes: r.bodyBytes, dialogTitle: 'Save $name');
    if (saved != null && context.mounted) toast(context, 'Saved $name');
  } catch (e) {
    if (context.mounted) toast(context, 'Could not save $name: $e', error: true);
  }
}
