import 'package:flutter/material.dart';
import 'package:video_player/video_player.dart';
import '../../api.dart';
import '../../main.dart';
import '../../theme.dart';
import '../../widgets/common.dart';
import '../../widgets/video_opener.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../../widgets/try_preview.dart';
import '../sheets.dart';

class VideoStep extends StatefulWidget {
  const VideoStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  State<VideoStep> createState() => _VideoStepState();
}

class _VideoStepState extends State<VideoStep> {
  String _quality = 'looks'; // draft | looks | delivery
  String? _loadedSlug;

  void Function(StepId) get go => widget.go;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final s = Scope.of(context);
    final briefQ = (s.project?['brief'] as Json?)?['renderQuality'] as String?;
    if (s.slug != _loadedSlug) {
      _loadedSlug = s.slug;
      _quality = const ['draft', 'looks', 'delivery'].contains(briefQ) ? briefQ! : 'looks';
    }
  }

  Future<void> _setQuality(String q) async {
    setState(() => _quality = q);
    final s = Scope.read(context);
    if (s.slug == null || s.api == null) return;
    try {
      await s.api!.updateBrief(s.slug!, renderQuality: q);
      await s.reload();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final nodes = s.nodes;
    final todo = nodes.where((n) => n['status'] == 'stale' || n['status'] == 'missing').toList();
    final hasVideo = p['hasVideo'] == true;
    final frames = ((p['frames'] as List?) ?? []).cast<String>();
    final log = ((s.job?['log'] as List?) ?? []).cast<String>();
    final failed = s.job?['state'] == 'error';

    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.video, go: go, checklist: false),
        const SizedBox(height: 10),
        if (p['hasScript'] == true) ...[
          TryPreview(
            title: 'Watch a short draft first',
            help: 'The first few seconds with your voice, made quickly at low quality. Good for checking the feel before the full video.',
            buttonLabel: 'Make a draft',
            busyLabel: 'Making your draft…',
            optionKey: '${p['slug']}-draft-${(p['history'] as List?)?.length ?? 0}-${(s.plan['stale'] as List?)?.length ?? 0}',
            request: (peek) => s.api!.previewRequest(s.slug!, kind: 'draft', scenes: 3, peek: peek),
            poll: () => s.api!.job(s.slug!),
            show: (key, type) => ClipPlayer(key: ValueKey(key), url: s.api!.previewUrl(s.slug!, key, 'draft')),
          ),
          const SizedBox(height: 4),
        ],
        Section(
          title: 'Build',
          help: 'Only what you changed is made again: new voices, layout and captions, then the video and the final check.',
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (p['hasScript'] != true) const Text('Write the script first.') else ...[
              if (s.proMode) ...[
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final n in nodes.where((n) => n['kind'] != 'script' && n['kind'] != 'visual' && n['kind'] != 'voice' || n['id'] == 'mix'))
                    _NodeChip(n),
                ]),
                const SizedBox(height: 12),
              ],
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Text('Quality:', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                  for (final (qId, qLabel) in const [('draft', 'Draft (fast)'), ('looks', 'Standard'), ('delivery', 'Delivery (best)')])
                    ChoiceChip(
                      label: Text(qLabel),
                      selected: _quality == qId,
                      onSelected: s.busy ? null : (_) => _setQuality(qId),
                    ),
                ]),
              ),
              Row(children: [
                Expanded(child: FilledButton.icon(
                  onPressed: s.busy ? null : () => runStage(context, 'build', quality: _quality),
                  icon: const Icon(Icons.movie_creation_outlined),
                  label: Text(s.busy ? 'Making your video…' : todo.isEmpty ? (hasVideo ? 'Everything is up to date' : 'Make my video') : 'Make the video (${todo.length} part${todo.length == 1 ? '' : 's'} to update)'),
                )),
                if (todo.isNotEmpty && hasVideo) ...[const SizedBox(width: 8), OutlinedButton(onPressed: () => showSheet(context, (_) => const WhySheet()), child: const Text('Why?'))],
              ]),
              if (hasVideo && todo.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: TextButton(onPressed: s.busy ? null : () => runStage(context, 'build', force: true, quality: _quality), child: const Text('Start over and make everything again'))),
            ],
            if (log.isNotEmpty && (failed || s.proMode)) ...[
              const SizedBox(height: 14),
              if (failed) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Making the video stopped: ${s.job?['error']}', style: const TextStyle(color: Palette.bad, fontWeight: FontWeight.w600))),
              LogPanel(log, height: 160),
            ],
          ]),
        ),
        if (hasVideo) ...[
          const SizedBox(height: 12),
          Section(
            title: 'Preview',
            trailing: s.busy ? const Pill('updating…', color: Palette.warn) : (todo.isEmpty ? const Pill('matches your script', color: Palette.ok, icon: Icons.check) : const Pill('out of date', color: Palette.warn)),
            child: Column(children: [
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 20, horizontal: 12),
                decoration: BoxDecoration(
                  color: const Color(0xFF050C14),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: AbyssalTokens.of(context).border),
                ),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 300),
                    child: Container(
                      decoration: BoxDecoration(
                        borderRadius: BorderRadius.circular(18),
                        border: Border.all(color: const Color(0xFF5FE3D2).withValues(alpha: .38), width: 1.5),
                        boxShadow: [
                          BoxShadow(color: const Color(0xFF0E5B66).withValues(alpha: .28), blurRadius: 24, offset: const Offset(0, 10)),
                        ],
                      ),
                      child: ClipPlayer(key: ValueKey('${s.slug}-${s.mediaVersion}'), url: s.api!.videoUrl(s.slug!, s.mediaVersion)),
                    ),
                  ),
                ),
              ),
              if (frames.isNotEmpty) ...[
                const SizedBox(height: 14),
                Align(alignment: Alignment.centerLeft, child: Text('Frame → script line', style: t.textTheme.labelLarge)),
                const SizedBox(height: 8),
                SizedBox(height: 120, child: ListView(scrollDirection: Axis.horizontal, children: [
                  for (final f in frames)
                    Padding(padding: const EdgeInsets.only(right: 10), child: InkWell(
                      borderRadius: BorderRadius.circular(10),
                      onTap: () { go(StepId.script); toast(context, 'Scene $f — edit its narration, picture or text in the script'); },
                      child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Stack(children: [
                        Image.network(s.api!.frameUrl(s.slug!, f, s.mediaVersion), height: 120, errorBuilder: (_, _, _) => const SizedBox(width: 68, height: 120)),
                        Positioned(left: 4, bottom: 4, child: Pill(f, color: Colors.white)),
                      ])),
                    )),
                ])),
              ],
            ]),
          ),
        ],
        const SizedBox(height: 8),
        StepChecklist(step: StepId.video, go: go),
      ])),
    ]);
  }
}

class _NodeChip extends StatelessWidget {
  const _NodeChip(this.n);
  final Json n;
  @override
  Widget build(BuildContext context) {
    final st = n['status'];
    final ok = st == 'fresh' || st == 'source' || st == 'pinned';
    return Tooltip(
      message: ok ? 'Up to date' : ((n['reasons'] as List?)?.join(' ') ?? ''),
      child: Pill('${n['label']}', color: ok ? Palette.ok : Palette.warn, icon: ok ? Icons.check : Icons.schedule),
    );
  }
}

/// Plays a finished video or a short preview. Give it a [url] from the studio server,
/// or an [asset] that ships inside the app (style previews do).
class ClipPlayer extends StatefulWidget {
  const ClipPlayer({
    super.key,
    this.url,
    this.asset,
    this.autoPlay = false,
    this.muted = false,
    this.fit = BoxFit.contain,
    this.showControls = true,
  }) : assert(url != null || asset != null, 'Give ClipPlayer a url or an asset');

  final String? url;
  final String? asset;
  final bool autoPlay;
  final bool muted;
  final BoxFit fit;
  final bool showControls;

  @override
  State<ClipPlayer> createState() => _PlayerState();
}

class _PlayerState extends State<ClipPlayer> {
  VideoPlayerController? c;
  bool ready = false;
  bool failed = false;
  bool opening = false;

  @override
  void initState() {
    super.initState();
    if (!desktopVideoUnsupported) _start();
  }

  Future<void> _start() async {
    final asset = widget.asset;
    final url = widget.url;
    if (asset == null && url == null) return;
    final next = asset != null ? VideoPlayerController.asset(asset) : VideoPlayerController.networkUrl(Uri.parse(url!));
    c = next;
    next.addListener(() { if (mounted) setState(() {}); });
    try {
      await next.initialize();
      if (!mounted) return;
      await next.setLooping(true);
      if (widget.muted) await next.setVolume(0);
      if (widget.autoPlay) await next.play();
      setState(() => ready = true);
    } catch (_) {
      // A bundled clip can be missing in an old build; fall back to the server copy when there is one.
      if (asset != null && url != null && mounted) {
        try {
          final fallback = VideoPlayerController.networkUrl(Uri.parse(url));
          await fallback.initialize();
          if (!mounted) return;
          await fallback.setLooping(true);
          if (widget.muted) await fallback.setVolume(0);
          if (widget.autoPlay) await fallback.play();
          await next.dispose();
          c = fallback;
          fallback.addListener(() { if (mounted) setState(() {}); });
          setState(() => ready = true);
          return;
        } catch (_) { /* show the plain error below */ }
      }
      if (mounted) setState(() => failed = true);
    }
  }

  @override
  void didUpdateWidget(ClipPlayer old) {
    super.didUpdateWidget(old);
    if (old.url != widget.url || old.asset != widget.asset) {
      c?.dispose();
      c = null;
      ready = false;
      failed = false;
      if (!desktopVideoUnsupported) _start();
    }
  }

  @override
  void dispose() {
    c?.dispose();
    super.dispose();
  }

  Future<void> _openExternal() async {
    setState(() => opening = true);
    try {
      if (widget.asset != null) {
        await openDesktopVideoAsset(widget.asset!);
      } else {
        await openDesktopVideo(widget.url!);
      }
    } catch (e) {
      if (mounted) toast(context, 'Could not open video: $e', error: true);
    } finally {
      if (mounted) setState(() => opening = false);
    }
  }

  Widget _video(VideoPlayerController ctrl) {
    if (widget.fit == BoxFit.cover) {
      final size = ctrl.value.size;
      return SizedBox.expand(
        child: FittedBox(
          fit: BoxFit.cover,
          clipBehavior: Clip.hardEdge,
          child: SizedBox(width: size.width, height: size.height, child: VideoPlayer(ctrl)),
        ),
      );
    }
    return AspectRatio(aspectRatio: ctrl.value.aspectRatio, child: VideoPlayer(ctrl));
  }

  @override
  Widget build(BuildContext context) {
    if (desktopVideoUnsupported) {
      final isStyleClip = widget.asset != null;
      return AspectRatio(
        aspectRatio: 9 / 16,
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.play_circle_outline, size: 52, color: Palette.seafoam),
              const SizedBox(height: 12),
              Text(isStyleClip ? 'See this look in motion' : 'Your video is ready', textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              Text(
                isStyleClip ? 'Opens the 5-second sample in your player.' : 'Inline video preview uses your system player on desktop.',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: const Color(0xFFBFEEE8)),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: opening ? null : _openExternal,
                icon: opening ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.open_in_new),
                label: Text(opening ? 'Opening…' : (isStyleClip ? 'Play sample' : 'Watch video')),
              ),
              if (widget.url != null) ...[
                const SizedBox(height: 8),
                TextButton.icon(
                  onPressed: () => copyText(context, widget.url!, 'Copied video URL'),
                  icon: const Icon(Icons.copy, size: 16),
                  label: const Text('Copy video URL'),
                ),
              ],
            ],
          ),
        ),
      );
    }
    if (failed) return const AspectRatio(aspectRatio: 9 / 16, child: Center(child: Text("Couldn't load the video")));
    if (!ready || c == null) return const AspectRatio(aspectRatio: 9 / 16, child: Center(child: CircularProgressIndicator()));
    final ctrl = c!;
    return ClipRRect(
      borderRadius: BorderRadius.circular(16),
      child: widget.showControls
          ? Stack(alignment: Alignment.bottomCenter, children: [
              GestureDetector(onTap: () => ctrl.value.isPlaying ? ctrl.pause() : ctrl.play(), child: _video(ctrl)),
              if (!ctrl.value.isPlaying) IgnorePointer(child: Center(child: Container(padding: const EdgeInsets.all(14), decoration: const BoxDecoration(color: Colors.black54, shape: BoxShape.circle), child: const Icon(Icons.play_arrow, color: Colors.white, size: 38)))),
              VideoProgressIndicator(ctrl, allowScrubbing: true, padding: EdgeInsets.zero),
            ])
          : _video(ctrl),
    );
  }
}
