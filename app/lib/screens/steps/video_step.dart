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
import 'scene_studio.dart';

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

  /// From a moment in the video to the place that fixes it.
  Future<void> _fixScene(BuildContext context, String id) async {
    final s = Scope.read(context);
    final picked = await showSheet<String>(
      context,
      (c) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 20),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text('Scene ${sceneNo(s.project?['script'], id)}', style: Theme.of(c).textTheme.titleMedium),
          ListTile(leading: const Icon(Icons.image_outlined), title: const Text('Change the picture'), subtitle: const Text('Comment on it, redraw it or use your own'), onTap: () => Navigator.pop(c, 'picture')),
          ListTile(leading: const Icon(Icons.edit_note), title: const Text('Change the words'), subtitle: const Text('Open this scene in the script'), onTap: () => Navigator.pop(c, 'words')),
        ]),
      ),
    );
    if (!context.mounted || picked == null) return;
    if (picked == 'picture') {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SceneStudio(sceneId: id)));
    } else {
      s.showScene(id);
      go(StepId.script);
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
        if (hasVideo) ...[
          const SizedBox(height: 12),
          Section(
            title: 'Your video',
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
              if (p['script'] != null) ...[
                const SizedBox(height: 14),
                Align(alignment: Alignment.centerLeft, child: Text('Something not right? Tap that moment', style: t.textTheme.labelLarge)),
                const SizedBox(height: 8),
                SizedBox(height: 120, child: ListView(scrollDirection: Axis.horizontal, children: [
                  for (final f in [for (final sc in ((p['script'] as Json)['scenes'] as List).cast<Json>()) '${sc['id']}'])
                    Padding(padding: const EdgeInsets.only(right: 10), child: InkWell(
                      borderRadius: BorderRadius.circular(10),
                      onTap: () => _fixScene(context, f),
                      child: ClipRRect(borderRadius: BorderRadius.circular(10), child: Stack(children: [
                        if (frames.contains(f)) Image.network(s.api!.frameUrl(s.slug!, f, s.mediaVersion), height: 120, width: 68, fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox(width: 68, height: 120))
                        else Container(width: 68, height: 120, color: const Color(0xFF12313A), child: const Icon(Icons.image_outlined, color: Colors.white38)),
                        Positioned(left: 4, bottom: 4, child: Pill(sceneNo(p['script'], f), color: Colors.white)),
                      ])),
                    )),
                ])),
              ],
            ]),
          ),
        ],
        const SizedBox(height: 12),
        if (p['hasScript'] == true && s.proMode) ...[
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
          title: hasVideo ? 'Update your video' : 'Make your video',
          help: 'Only what you changed is made again.',
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (p['hasScript'] != true) const Text('Write the script first.') else ...[
              if (s.proMode) ...[
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final n in nodes.where((n) => n['kind'] != 'script' && n['kind'] != 'visual' && n['kind'] != 'voice' || n['id'] == 'mix'))
                    _NodeChip(n),
                ]),
                const SizedBox(height: 12),
              ],
              if (s.proMode) Padding(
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
                  label: Text(s.busy ? 'Making your video…' : todo.isEmpty ? (hasVideo ? 'Everything is up to date' : 'Make my video') : (hasVideo ? 'Update my video' : 'Make my video')),
                )),
                if (todo.isNotEmpty && hasVideo) ...[const SizedBox(width: 8), OutlinedButton(onPressed: () => showSheet(context, (_) => const WhySheet()), child: const Text('Why?'))],
              ]),
              if (hasVideo && todo.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: TextButton(onPressed: s.busy ? null : () => runStage(context, 'build', force: true, quality: _quality), child: const Text('Start over and make everything again'))),
            ],
            if (failed) ...[
              const SizedBox(height: 14),
              Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Making the video stopped: ${s.job?['error']}', style: const TextStyle(color: Palette.bad, fontWeight: FontWeight.w600))),
              if (!s.isSaas && log.isNotEmpty) LogPanel(log, height: 160),
            ] else if (s.busy && s.isSaas && log.isNotEmpty) ...[
              const SizedBox(height: 14),
              Container(
                width: double.infinity,
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: .5), borderRadius: BorderRadius.circular(12)),
                child: Text(log.last, style: Theme.of(context).textTheme.bodyMedium),
              ),
            ] else if (!s.isSaas && log.isNotEmpty && s.proMode) ...[
              const SizedBox(height: 14),
              LogPanel(log, height: 160),
            ],
          ]),
        ),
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
        child: Container(
          decoration: BoxDecoration(color: const Color(0xFF0A1626), borderRadius: BorderRadius.circular(16)),
          padding: const EdgeInsets.all(10),
          child: FittedBox(fit: BoxFit.scaleDown, child: SizedBox(width: 220, child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.play_circle_outline, size: 52, color: Palette.seafoam),
              const SizedBox(height: 12),
              Text(isStyleClip ? 'See this look in motion' : 'Watch your video', textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              Text(
                isStyleClip ? 'Opens the 5-second sample in your player.' : 'Opens in your video player.',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(color: const Color(0xFFBFEEE8)),
              ),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: opening ? null : _openExternal,
                icon: opening ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.open_in_new),
                label: Text(opening ? 'Opening…' : (isStyleClip ? 'Play sample' : 'Watch video')),
              ),
            ],
          ))),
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
