import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
import '../widgets/common.dart';
import '../widgets/sample_player.dart';
import 'project_screen.dart';
import 'steps/scene_studio.dart';
import 'steps/video_step.dart' show ClipPlayer;

/// What exists of the video right now, scene by scene. Only real things: nothing is mocked up.
class _Made {
  _Made(AppState s) {
    final p = s.project!;
    final script = p['script'] as Json?;
    final film = (p['pictures'] as Json?)?['film'] == true;
    scenes = [for (final sc in ((script?['scenes'] as List?) ?? const []).cast<Json>()) SceneArtView.of(s, sc)];
    pictured = [for (final v in scenes) v.mine || v.kind == 'generated' || (v.previewUrl != null && (v.kind == 'drawn' || film))];
    voiced = [for (final v in scenes) p['timing'] != null && s.nodes.any((n) => n['id'] == 'voice:${v.id}' && n['status'] == 'fresh')];
    hasVideo = p['hasVideo'] == true;
    current = hasVideo && p['upToDate'] == true;
  }

  late final List<SceneArtView> scenes;
  late final List<bool> pictured, voiced;
  late final bool hasVideo, current;

  int get pictures => pictured.where((x) => x).length;
  int get voices => voiced.where((x) => x).length;

  /// One line saying how far it is.
  String get summary {
    if (scenes.isEmpty) return 'Nothing made yet';
    if (hasVideo) return current ? 'Video ready' : 'Video needs updating';
    final n = scenes.length;
    return [
      'Script ready',
      if (voices == n) 'voice ready' else if (voices > 0) 'voice $voices of $n',
      if (pictures > 0) '$pictures of $n pictures',
    ].join(', ');
  }
}

/// The preview that stays with the person through every step of making a video.
class SoFar extends StatefulWidget {
  const SoFar({super.key, required this.step, required this.go});
  final StepId step;
  final void Function(StepId) go;
  @override
  State<SoFar> createState() => _SoFarState();
}

class _SoFarState extends State<SoFar> {
  final voice = SampleAudioPlayer();
  int scene = 0, plays = 0;
  bool watch = true;

  @override
  void dispose() {
    voice.dispose();
    super.dispose();
  }

  Future<void> _hear(AppState s, String id) async {
    try {
      await voice.playUrl(s.api!.voiceClipUrl(s.slug!, id, ++plays));
    } catch (_) {
      if (mounted) toast(context, 'Could not play that. Try again.', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    if (s.project == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final made = _Made(s);
    final n = made.scenes.length;
    final at = n == 0 ? 0 : scene.clamp(0, n - 1);
    // The Video and Publish steps already hold a player; a second one beside it would only confuse.
    final canWatch = made.hasVideo && widget.step != StepId.video && widget.step != StepId.publish;
    final playing = canWatch && watch;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Text('Your video so far', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
      Text(made.summary, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      const SizedBox(height: 10),
      Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 270),
          child: AspectRatio(
            aspectRatio: 9 / 16,
            // Edged like a phone screen, so it reads as the video even while a picture is loading.
            child: Container(
              foregroundDecoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: t.colorScheme.outlineVariant)),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), color: const Color(0xFF0A1626)),
              clipBehavior: Clip.antiAlias,
              child: playing
                  ? ClipPlayer(key: ValueKey('sofar-${s.slug}-${s.mediaVersion}'), url: s.api!.videoUrl(s.slug!, s.mediaVersion))
                  : n == 0
                      ? _Words('Your script appears here first.')
                      : Stack(fit: StackFit.expand, children: [
                          if (made.pictured[at]) ...[
                            ScenePicture(view: made.scenes[at]),
                            Positioned(left: 10, right: 10, bottom: 14, child: _Caption('${made.scenes[at].scene['narration'] ?? ''}')),
                          ] else
                            _Words('${made.scenes[at].scene['narration'] ?? ''}'),
                        ]),
            ),
          ),
        ),
      ),
      if (!playing && n > 0) ...[
        const SizedBox(height: 6),
        Row(mainAxisAlignment: MainAxisAlignment.center, children: [
          IconButton(visualDensity: VisualDensity.compact, tooltip: 'Previous scene', onPressed: at > 0 ? () => setState(() => scene = at - 1) : null, icon: const Icon(Icons.chevron_left)),
          Flexible(child: Text('Scene ${at + 1} of $n', maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.labelMedium)),
          IconButton(visualDensity: VisualDensity.compact, tooltip: 'Next scene', onPressed: at < n - 1 ? () => setState(() => scene = at + 1) : null, icon: const Icon(Icons.chevron_right)),
          IconButton(visualDensity: VisualDensity.compact, tooltip: made.voiced[at] ? 'Hear this scene' : 'Not voiced yet', onPressed: made.voiced[at] ? () => _hear(s, made.scenes[at].id) : null, icon: const Icon(Icons.volume_up_outlined)),
        ]),
      ],
      if (canWatch)
        Center(
          child: TextButton(onPressed: () => setState(() => watch = !watch), child: Text(watch ? 'Look through the scenes' : 'Watch the video')),
        ),
      const SizedBox(height: 8),
      _Line('Script', n > 0, n > 0 ? '$n scenes' : 'Not written', () => widget.go(StepId.script)),
      _Line('Voice', n > 0 && made.voices == n, n == 0 || made.voices == 0 ? 'Not recorded' : '${made.voices} of $n', () => widget.go(StepId.voice)),
      _Line('Pictures', n > 0 && made.pictures == n, n == 0 || made.pictures == 0 ? 'None yet' : '${made.pictures} of $n', () => widget.go(StepId.pictures)),
      _Line('Video', made.current, made.current ? 'Ready' : made.hasVideo ? 'Needs updating' : 'Not made', () => widget.go(StepId.video)),
    ]);
  }
}

class _Line extends StatelessWidget {
  const _Line(this.label, this.done, this.value, this.onTap);
  final String label, value;
  final bool done;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 7, horizontal: 4),
        child: Row(children: [
          Icon(done ? Icons.check_circle : Icons.radio_button_unchecked, size: 18, color: done ? Palette.ok : t.colorScheme.outline),
          const SizedBox(width: 10),
          Expanded(child: Text(label, style: const TextStyle(fontWeight: FontWeight.w600))),
          Text(value, style: t.textTheme.bodySmall),
        ]),
      ),
    );
  }
}

/// A scene with no picture yet: the words that will be said in it.
class _Words extends StatelessWidget {
  const _Words(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        color: const Color(0xFF0A1626),
        padding: const EdgeInsets.all(20),
        alignment: Alignment.center,
        child: Text(text, textAlign: TextAlign.center, maxLines: 9, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xFFDDF7F3), fontSize: 15, height: 1.45, fontWeight: FontWeight.w600)),
      );
}

class _Caption extends StatelessWidget {
  const _Caption(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .66), borderRadius: BorderRadius.circular(8)),
        child: Text(text, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 12)),
      );
}

/// Phones have no room beside the step, so the preview is one line above the buttons that opens in full.
class SoFarStrip extends StatelessWidget {
  const SoFarStrip({super.key, required this.step, required this.go});
  final StepId step;
  final void Function(StepId) go;
  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    if (s.project == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final made = _Made(s);
    final i = made.pictured.lastIndexOf(true);
    return Material(
      color: t.colorScheme.surfaceContainerHigh,
      child: InkWell(
        onTap: () => showSheet<void>(
          context,
          (c) => SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
            child: SoFar(step: step, go: (to) {
              Navigator.pop(c);
              go(to);
            }),
          ),
        ),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          child: Row(children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: SizedBox(
                width: 28,
                height: 44,
                child: i < 0 ? const ColoredBox(color: Color(0xFF0A1626), child: Icon(Icons.movie_outlined, size: 16, color: Palette.seafoam)) : FittedBox(fit: BoxFit.cover, clipBehavior: Clip.hardEdge, child: SizedBox(width: 112, height: 176, child: ScenePicture(view: made.scenes[i]))),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text('Your video so far', style: t.textTheme.labelLarge?.copyWith(fontWeight: FontWeight.w800)),
                Text(made.summary, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall),
              ]),
            ),
            const Icon(Icons.expand_less, semanticLabel: 'Open the preview'),
          ]),
        ),
      ),
    );
  }
}
