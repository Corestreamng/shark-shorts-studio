import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:share_plus/share_plus.dart';
import '../main.dart';
import 'common.dart';
import 'save_file.dart';

/// The two things people do with a finished video, large and first: keep it, and on a phone, send it on.
class VideoActions extends StatefulWidget {
  const VideoActions({super.key});
  @override
  State<VideoActions> createState() => _VideoActionsState();
}

class _VideoActionsState extends State<VideoActions> {
  bool busy = false;

  bool get _canShare => !kIsWeb && (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);

  Future<void> _do(Future<void> Function(String url, String name) work) async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      await work(s.api!.videoUrl(s.slug!, s.mediaVersion), '${s.slug}.mp4');
    } catch (_) {
      if (mounted) toast(context, 'That did not work. Check your internet and try again.', error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _share(String url, String name) async {
    final r = await http.get(Uri.parse(url)).timeout(const Duration(minutes: 5));
    if (r.statusCode >= 400) throw Exception('${r.statusCode}');
    await SharePlus.instance.share(ShareParams(files: [XFile.fromData(r.bodyBytes, mimeType: 'video/mp4')], fileNameOverrides: [name]));
  }

  @override
  Widget build(BuildContext context) {
    final save = FilledButton.icon(
      style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
      onPressed: busy ? null : () => _do((url, name) => saveDownload(context, url, name)),
      icon: const Icon(Icons.download),
      label: Text(busy ? 'One moment…' : 'Save video'),
    );
    if (!_canShare) return save;
    return Row(children: [
      Expanded(child: save),
      const SizedBox(width: 10),
      Expanded(
        child: FilledButton.tonalIcon(
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
          onPressed: busy ? null : () => _do(_share),
          icon: const Icon(Icons.share),
          label: const Text('Share'),
        ),
      ),
    ]);
  }
}
