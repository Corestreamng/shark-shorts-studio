import 'package:video_player/video_player.dart';

/// Shared URL-backed audio sample player for Web, Android, iOS, and macOS.
class VideoSampleAudioPlayer {
  VideoPlayerController? _controller;

  bool get canReplay => _controller != null;

  Future<void> playUrl(String url) async {
    await _controller?.dispose();
    final c = VideoPlayerController.networkUrl(Uri.parse(url));
    _controller = c;
    await c.initialize();
    await c.play();
  }

  Future<void> replay() async {
    final c = _controller;
    if (c == null) return;
    await c.seekTo(Duration.zero);
    await c.play();
  }

  Future<void> dispose() async {
    await _controller?.dispose();
    _controller = null;
  }
}

class SampleAudioPlayer extends VideoSampleAudioPlayer {}
