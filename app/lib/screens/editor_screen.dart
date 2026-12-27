import 'dart:async';
import 'dart:convert';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:video_player/video_player.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
import '../widgets/common.dart';
import '../widgets/downloads_card.dart';
import '../widgets/sample_player.dart';
import '../widgets/video_opener.dart';
import 'project_screen.dart';
import 'sheets.dart';
import 'steps/scene_studio.dart';
import 'steps/script_step.dart' show motionLabels, motions;
import 'steps/video_step.dart' show ClipPlayer;

/// The whole video on one screen: watch it, pick a moment on the timeline, change it, update the video.
class EditorScreen extends StatefulWidget {
  const EditorScreen({super.key, this.standalone = false});
  /// Opened straight from the home screen, so leaving it also closes the project.
  final bool standalone;
  @override
  State<EditorScreen> createState() => _EditorScreenState();
}

class _EditorScreenState extends State<EditorScreen> {
  AppState? _app;
  bool Function()? _outerHasEdits;
  Future<bool> Function()? _outerSaveEdits;

  VideoPlayerController? _video;
  String? _videoKey;
  Duration _at = Duration.zero;
  bool _playing = false;

  String? _selected;
  final _narration = TextEditingController(), _onScreen = TextEditingController(), _idea = TextEditingController();
  final _title = TextEditingController(), _hook = TextEditingController(), _ending = TextEditingController();
  List<(String, TextEditingController)> _lines = [];
  String _motion = 'push-in';
  /// What the boxes were filled from, and what they held then.
  String _source = '', _loaded = '';
  bool _saving = false;
  final _audio = SampleAudioPlayer();
  final _blocks = <String, GlobalKey>{};

  @override
  void initState() {
    super.initState();
    for (final c in [_narration, _onScreen, _idea, _title, _hook, _ending]) {
      c.addListener(_typed);
    }
  }

  void _typed() { if (mounted) setState(() {}); }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final s = Scope.of(context);
    if (_app == null) {
      _app = s;
      _outerHasEdits = s.hasEdits;
      _outerSaveEdits = s.saveEdits;
      // Anything that runs a job or redraws first saves what is typed here.
      s.hasEdits = () => dirty;
      s.saveEdits = _save;
    }
  }

  @override
  void dispose() {
    _app?.hasEdits = _outerHasEdits;
    _app?.saveEdits = _outerSaveEdits;
    _video?.dispose();
    _audio.dispose();
    for (final c in [_narration, _onScreen, _idea, _title, _hook, _ending, ..._lines.map((l) => l.$2)]) {
      c.dispose();
    }
    super.dispose();
  }

  Json? get _script => _app?.project?['script'] as Json?;
  List<Json> get _scenes => ((_script?['scenes'] as List?) ?? const []).cast<Json>();

  /// Where each scene sits in the video that was last made.
  Map<String, (double, double)> get _timing => {
        for (final t in (((_app?.project?['timing'] as Json?)?['scenes'] as List?) ?? const []).cast<Json>())
          '${t['id']}': ((t['start'] as num).toDouble(), (t['duration'] as num).toDouble()),
      };

  double _seconds(Json scene) => _timing['${scene['id']}']?.$2 ?? max(1.5, '${scene['narration']}'.split(RegExp(r'\s+')).length / 2.6);

  // ---------- the boxes

  String _values() => jsonEncode([_narration.text, _onScreen.text, _idea.text, _motion, _title.text, _hook.text, _ending.text, for (final l in _lines) l.$2.text]);
  bool get dirty => _source.isNotEmpty && _values() != _loaded;

  void _load(Json scene) {
    final visual = scene['visual'] as Json;
    for (final l in _lines) {
      l.$2.dispose();
    }
    _lines = [for (final l in ((scene['lines'] as List?) ?? const []).cast<Json>()) ('${l['speaker']}', TextEditingController(text: '${l['text']}')..addListener(_typed))];
    _narration.text = '${scene['narration'] ?? ''}';
    _onScreen.text = '${scene['onScreen'] ?? ''}';
    _idea.text = '${visual['prompt'] ?? ''}';
    _motion = '${visual['motion'] ?? 'push-in'}';
    _title.text = '${_script!['title'] ?? ''}';
    _hook.text = '${_script!['hook'] ?? ''}';
    _ending.text = '${_script!['cta'] ?? ''}';
    _loaded = _values();
  }

  /// Fill the boxes when another scene is chosen, or the script changed somewhere else.
  void _sync() {
    final scene = _scenes.where((x) => x['id'] == _selected).firstOrNull ?? _scenes.firstOrNull;
    if (scene == null) return;
    _selected = '${scene['id']}';
    final source = jsonEncode([scene, _script!['title'], _script!['hook'], _script!['cta']]);
    if (source == _source) return;
    _source = source;
    _loadQuietly(scene);
  }

  bool _filling = false;
  void _loadQuietly(Json scene) {
    // The boxes are being filled during a build, so their listeners must not ask for another one.
    _filling = true;
    for (final c in [_narration, _onScreen, _idea, _title, _hook, _ending]) {
      c.removeListener(_typed);
    }
    _load(scene);
    for (final c in [_narration, _onScreen, _idea, _title, _hook, _ending]) {
      c.addListener(_typed);
    }
    _filling = false;
  }

  Json _draft() {
    final d = jsonDecode(jsonEncode(_script)) as Json;
    d['title'] = _title.text.trim();
    d['hook'] = _hook.text.trim();
    d['cta'] = _ending.text.trim();
    final sc = (d['scenes'] as List).cast<Json>().firstWhere((x) => x['id'] == _selected);
    final spoken = [for (final l in _lines) if (l.$2.text.trim().isNotEmpty) {'speaker': l.$1, 'text': l.$2.text.trim()}];
    if (spoken.isNotEmpty) {
      sc['lines'] = spoken;
      sc['narration'] = spoken.map((l) => l['text']).join(' ');
    } else {
      sc.remove('lines');
      sc['narration'] = _narration.text.trim();
    }
    if (_onScreen.text.trim().isEmpty) { sc.remove('onScreen'); } else { sc['onScreen'] = _onScreen.text.trim(); }
    (sc['visual'] as Json)['prompt'] = _idea.text.trim();
    (sc['visual'] as Json)['motion'] = _motion;
    return d;
  }

  Future<bool> _put(Json script, String reason) async {
    final s = _app!;
    setState(() => _saving = true);
    try {
      await s.api!.saveScript(s.slug!, script, reason);
      _source = '';
      await s.reload();
      return true;
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
      return false;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<bool> _save() => _put(_draft(), 'edited in the editor');

  void _revert() => setState(() => _source = '');

  /// Keep or drop what was typed before moving somewhere else.
  Future<bool> _settle() async {
    if (!dirty) return true;
    return _save();
  }

  // ---------- scenes (Pro)

  /// Change the list of scenes, then show the one [change] names (it only exists once saved).
  Future<void> _restructure(String reason, String Function(List<Json> scenes, int at) change) async {
    if (!await _settle()) return;
    final d = jsonDecode(jsonEncode(_script)) as Json;
    final list = (d['scenes'] as List).cast<Json>().toList();
    final at = list.indexWhere((x) => x['id'] == _selected);
    if (at < 0) return;
    final show = change(list, at);
    d['scenes'] = list;
    if (await _put(d, reason) && mounted) setState(() => _selected = show);
  }

  Future<void> _move(int by) => _restructure('moved a scene', (list, at) {
        final to = (at + by).clamp(0, list.length - 1);
        list.insert(to, list.removeAt(at));
        return '${list[to]['id']}';
      });

  Future<void> _duplicate() => _restructure('copied a scene', (list, at) {
        final ids = {for (final x in list) '${x['id']}'};
        var n = list.length + 1;
        while (ids.contains('s$n')) {
          n++;
        }
        list.insert(at + 1, {...jsonDecode(jsonEncode(list[at])) as Json, 'id': 's$n'});
        return 's$n';
      });

  Future<void> _delete() async {
    final n = _scenes.indexWhere((x) => x['id'] == _selected) + 1;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Delete scene $n?'),
        content: const Text('Its words and picture leave the video. "History" on the Script step brings it back.'),
        actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep it')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Delete'))],
      ),
    );
    if (ok != true) return;
    await _restructure('removed a scene', (list, at) {
      list.removeAt(at);
      return '${list[min(at, list.length - 1)]['id']}';
    });
  }

  // ---------- playing

  void _ensureVideo() {
    final s = _app!;
    if (desktopVideoUnsupported || s.project?['hasVideo'] != true) return;
    final key = '${s.slug} ${s.mediaVersion}';
    if (key == _videoKey) return;
    _videoKey = key;
    _video?.dispose();
    final next = VideoPlayerController.networkUrl(Uri.parse(s.api!.videoUrl(s.slug!, s.mediaVersion)));
    _video = next;
    next.initialize().then((_) {
      if (!mounted || _video != next) return;
      next.addListener(_tick);
      setState(() {});
    }).catchError((Object _) {
      if (mounted && _video == next) setState(() => _video = null);
    });
  }

  void _tick() {
    final v = _video?.value;
    if (v == null || !mounted || _filling) return;
    setState(() {
      _at = v.position;
      _playing = v.isPlaying;
      // While it plays, the panel follows along; typing is never pulled away from under the writer.
      if (_playing && !dirty) {
        final here = _sceneAt(_at);
        if (here != null && here != _selected) {
          _selected = here;
          _reveal();
        }
      }
    });
  }

  String? _sceneAt(Duration at) {
    final sec = at.inMilliseconds / 1000;
    for (final e in _timing.entries) {
      if (sec >= e.value.$1 && sec < e.value.$1 + e.value.$2) return e.key;
    }
    return null;
  }

  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
        final c = _blocks[_selected]?.currentContext;
        if (c != null) Scrollable.ensureVisible(c, alignment: .5, duration: const Duration(milliseconds: 200));
      });

  Future<void> _select(String id, [double within = 0]) async {
    if (id != _selected && !await _settle()) return;
    if (!mounted) return;
    setState(() => _selected = id);
    _reveal();
    final t = _timing[id];
    if (t != null) await _video?.seekTo(Duration(milliseconds: ((t.$1 + t.$2 * within) * 1000).round() + 20));
  }

  void _step(int by) {
    final i = _scenes.indexWhere((x) => x['id'] == _selected) + by;
    if (i >= 0 && i < _scenes.length) _select('${_scenes[i]['id']}');
  }

  void _toggle() {
    final v = _video;
    if (v == null || !v.value.isInitialized) return;
    v.value.isPlaying ? v.pause() : v.play();
  }

  KeyEventResult _key(FocusNode _, KeyEvent e) {
    // Space and the arrows belong to the text box while someone is typing in it.
    if (e is! KeyDownEvent || FocusManager.instance.primaryFocus?.context?.widget is EditableText) return KeyEventResult.ignored;
    if (e.logicalKey == LogicalKeyboardKey.space) { _toggle(); return KeyEventResult.handled; }
    if (e.logicalKey == LogicalKeyboardKey.arrowRight) { _step(1); return KeyEventResult.handled; }
    if (e.logicalKey == LogicalKeyboardKey.arrowLeft) { _step(-1); return KeyEventResult.handled; }
    return KeyEventResult.ignored;
  }

  Future<void> _hear() async {
    final s = _app!;
    try {
      await _video?.pause();
      await _audio.playUrl(s.api!.voiceClipUrl(s.slug!, _selected!, s.mediaVersion));
    } catch (e) {
      if (mounted) toast(context, 'Could not play it: $e', error: true);
    }
  }

  Future<void> _ai() async {
    if (!await _settle() || !mounted) return;
    final n = _scenes.indexWhere((x) => x['id'] == _selected) + 1;
    await showSheet(context, (_) => ReviseSheet(scenes: [_selected!], title: 'Change scene $n'));
  }

  Future<void> _picture() async {
    if (!await _settle() || !mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SceneStudio(sceneId: _selected!)));
  }

  Future<void> _leave() async {
    final ok = await _settle();
    if (!ok || !mounted) return;
    final s = _app!;
    Navigator.pop(context);
    if (widget.standalone) {
      s.close();
      s.refreshProjects();
    }
  }

  Future<void> _allSteps() async {
    if (!await _settle() || !mounted) return;
    if (!widget.standalone) return Navigator.pop(context);
    Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => const ProjectScreen()));
  }

  // ---------- layout

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p != null) {
      _sync();
      _ensureVideo();
    }
    final stale = ((s.plan['stale'] as List?) ?? const []).isNotEmpty;
    final wide = MediaQuery.sizeOf(context).width >= 900;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) _leave(); },
      child: Focus(
        autofocus: true,
        onKeyEvent: _key,
        child: Scaffold(
          appBar: AppBar(
            leading: BackButton(onPressed: _leave),
            title: Text('${p?['title'] ?? 'Editor'}', maxLines: 1, overflow: TextOverflow.ellipsis),
            actions: [
              if (wide) TextButton.icon(onPressed: _allSteps, icon: const Icon(Icons.view_list_outlined), label: const Text('All steps'))
              else IconButton(tooltip: 'All steps', icon: const Icon(Icons.view_list_outlined), onPressed: _allSteps),
              IconButton(
                tooltip: 'Download',
                icon: const Icon(Icons.download_outlined),
                onPressed: () => showSheet(context, (_) => const SingleChildScrollView(padding: EdgeInsets.all(14), child: DownloadsCard())),
              ),
              Padding(
                padding: const EdgeInsets.only(right: 8),
                child: FilledButton(
                  onPressed: s.busy || p == null || (!stale && p['hasVideo'] == true && !dirty) ? null : () => runStage(context, 'build'),
                  child: Text(p?['hasVideo'] == true ? (wide ? 'Update video' : 'Update') : (wide ? 'Make video' : 'Make')),
                ),
              ),
            ],
          ),
          body: p == null || _script == null
              ? const Center(child: CircularProgressIndicator())
              : Column(children: [
                  if (s.busy) _progress(s),
                  Expanded(
                    child: wide
                        ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            SizedBox(width: (MediaQuery.sizeOf(context).height * .36).clamp(280, 460), child: Padding(padding: const EdgeInsets.all(14), child: _stage(context, s, stale))),
                            const VerticalDivider(width: 1),
                            Expanded(child: ListView(padding: const EdgeInsets.all(18), children: [Constrained(child: _panel(context, s))])),
                          ])
                        : ListView(padding: const EdgeInsets.all(12), children: [
                            SizedBox(height: (MediaQuery.sizeOf(context).height * .4).clamp(240, 520), child: _stage(context, s, stale)),
                            const SizedBox(height: 10),
                            _timeline(context, s),
                            const SizedBox(height: 12),
                            _panel(context, s),
                          ]),
                  ),
                  if (wide) Padding(padding: const EdgeInsets.fromLTRB(14, 0, 14, 12), child: _timeline(context, s)),
                ]),
        ),
      ),
    );
  }

  Widget _progress(AppState s) {
    final log = ((s.job?['log'] as List?) ?? const []).cast<String>().where((l) => l.trim().isNotEmpty).toList();
    return Column(children: [
      const LinearProgressIndicator(minHeight: 3),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
        child: Row(children: [
          Expanded(child: Text(s.proMode && log.isNotEmpty ? log.last : 'Working on your video…', maxLines: 1, overflow: TextOverflow.ellipsis)),
          TextButton(onPressed: s.cancelJob, child: const Text('Cancel')),
        ]),
      ),
    ]);
  }

  /// The video itself, or the chosen scene's picture until there is a video to play here.
  Widget _stage(BuildContext context, AppState s, bool stale) {
    final v = _video;
    final Widget screen;
    if (v != null && v.value.isInitialized) {
      screen = Column(mainAxisSize: MainAxisSize.min, children: [
        Flexible(
          child: AspectRatio(
            aspectRatio: v.value.aspectRatio,
            child: GestureDetector(
              onTap: _toggle,
              child: ClipRRect(borderRadius: BorderRadius.circular(14), child: VideoPlayer(v)),
            ),
          ),
        ),
        Row(children: [
          IconButton(tooltip: _playing ? 'Pause' : 'Play', icon: Icon(_playing ? Icons.pause : Icons.play_arrow), onPressed: _toggle),
          Text('${_clock(_at)} / ${_clock(v.value.duration)}', style: Theme.of(context).textTheme.labelMedium),
          const SizedBox(width: 10),
          Expanded(child: VideoProgressIndicator(v, allowScrubbing: true)),
        ]),
      ]);
    } else if (s.project?['hasVideo'] == true && desktopVideoUnsupported) {
      screen = ClipPlayer(url: s.api!.videoUrl(s.slug!, s.mediaVersion));
    } else {
      final frame = ((s.project?['frames'] as List?) ?? const []).contains(_selected);
      screen = AspectRatio(
        aspectRatio: 9 / 16,
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: frame
              ? Image.network(s.api!.frameUrl(s.slug!, _selected!, s.mediaVersion), fit: BoxFit.cover, errorBuilder: (_, _, _) => const _NoPicture())
              : const _NoPicture(),
        ),
      );
    }
    return Column(children: [
      Expanded(child: Center(child: screen)),
      if (stale && s.project?['hasVideo'] == true) const Pill('Your changes are not in the video yet', color: Palette.warn, icon: Icons.update),
    ]);
  }

  static String _clock(Duration d) => '${d.inMinutes}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

  Widget _timeline(BuildContext context, AppState s) {
    final t = Theme.of(context);
    final scenes = _scenes;
    final total = scenes.fold<double>(0, (n, x) => n + _seconds(x));
    final here = _sceneAt(_at);
    final frames = ((s.project?['frames'] as List?) ?? const []);
    return LayoutBuilder(builder: (context, box) {
      final perSecond = max(box.maxWidth / max(total, 1), 14.0);
      return SizedBox(
        height: 86,
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(children: [
            for (final (i, sc) in scenes.indexed)
              Builder(builder: (context) {
                final id = '${sc['id']}';
                final width = max(64.0, _seconds(sc) * perSecond - 4);
                final on = id == _selected;
                final span = _timing[id];
                final head = here == id && span != null && span.$2 > 0 ? ((_at.inMilliseconds / 1000 - span.$1) / span.$2).clamp(0.0, 1.0) : null;
                return Padding(
                  key: _blocks.putIfAbsent(id, () => GlobalKey()),
                  padding: const EdgeInsets.only(right: 4),
                  child: Semantics(
                    button: true,
                    selected: on,
                    label: 'Scene ${i + 1}',
                    child: GestureDetector(
                      onTapUp: (d) => _select(id, (d.localPosition.dx / width).clamp(0.0, .98)),
                      child: Container(
                        width: width,
                        clipBehavior: Clip.antiAlias,
                        decoration: BoxDecoration(
                          color: t.colorScheme.surfaceContainerHighest,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(color: on ? Palette.seafoam : t.colorScheme.outlineVariant, width: on ? 2 : 1),
                        ),
                        child: Stack(children: [
                          if (frames.contains(id))
                            Positioned.fill(child: Opacity(opacity: .45, child: Image.network(s.api!.frameUrl(s.slug!, id, s.mediaVersion), fit: BoxFit.cover, errorBuilder: (_, _, _) => const SizedBox.shrink()))),
                          Padding(
                            padding: const EdgeInsets.all(6),
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text('${i + 1} · ${_seconds(sc).round()}s', style: t.textTheme.labelSmall?.copyWith(fontWeight: FontWeight.w800)),
                              const SizedBox(height: 2),
                              Expanded(child: Text('${sc['narration']}', maxLines: 3, overflow: TextOverflow.ellipsis, style: t.textTheme.labelSmall)),
                            ]),
                          ),
                          if (head != null) Positioned(left: head * (width - 2), top: 0, bottom: 0, child: Container(width: 2, color: Colors.white)),
                        ]),
                      ),
                    ),
                  ),
                );
              }),
          ]),
        ),
      );
    });
  }

  Widget _panel(BuildContext context, AppState s) {
    final t = Theme.of(context);
    final scenes = _scenes;
    final i = scenes.indexWhere((x) => x['id'] == _selected);
    if (i < 0) return const SizedBox.shrink();
    final spoken = s.nodes.any((n) => n['id'] == 'voice:$_selected' && n['status'] == 'fresh');
    final cast = {for (final c in ((_script?['cast'] as List?) ?? const []).cast<Json>()) '${c['id']}': '${c['name']}'};
    final busy = s.busy || _saving;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text('Scene ${i + 1} of ${scenes.length}', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
        IconButton(tooltip: 'Previous scene', icon: const Icon(Icons.chevron_left), onPressed: i > 0 ? () => _step(-1) : null),
        IconButton(tooltip: 'Next scene', icon: const Icon(Icons.chevron_right), onPressed: i < scenes.length - 1 ? () => _step(1) : null),
      ]),
      const SizedBox(height: 6),
      if (_lines.isEmpty)
        TextField(controller: _narration, minLines: 2, maxLines: 8, decoration: const InputDecoration(labelText: 'What is said', border: OutlineInputBorder()))
      else
        for (final l in _lines) Padding(padding: const EdgeInsets.only(bottom: 8), child: TextField(controller: l.$2, maxLines: null, decoration: InputDecoration(labelText: cast[l.$1] ?? 'Narrator', border: const OutlineInputBorder()))),
      if (dirty) ...[
        const SizedBox(height: 8),
        Row(children: [
          Expanded(child: FilledButton(onPressed: busy ? null : _save, child: const Text('Save change'))),
          const SizedBox(width: 8),
          TextButton(onPressed: busy ? null : _revert, child: const Text('Undo typing')),
        ]),
      ],
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 8, children: [
        FilledButton.tonalIcon(onPressed: busy ? null : _picture, icon: const Icon(Icons.image_outlined, size: 18), label: const Text('Change picture')),
        FilledButton.tonalIcon(onPressed: busy ? null : _ai, icon: const Icon(Icons.auto_fix_high, size: 18), label: const Text('Ask AI')),
        if (spoken) OutlinedButton.icon(onPressed: _hear, icon: const Icon(Icons.volume_up_outlined, size: 18), label: const Text('Hear it')),
      ]),
      if (s.proMode) ...[
        const SizedBox(height: 16),
        TextField(controller: _onScreen, decoration: const InputDecoration(labelText: 'On-screen text', border: OutlineInputBorder())),
        const SizedBox(height: 10),
        TextField(controller: _idea, minLines: 2, maxLines: 6, decoration: const InputDecoration(labelText: 'Picture idea', border: OutlineInputBorder())),
        const SizedBox(height: 10),
        DropdownButtonFormField<String>(
          key: ValueKey('motion $_selected $_motion'),
          initialValue: motions.contains(_motion) ? _motion : 'push-in',
          decoration: const InputDecoration(labelText: 'Camera motion', border: OutlineInputBorder()),
          items: [for (final m in motions) DropdownMenuItem(value: m, child: Text(motionLabels[m]!))],
          onChanged: (v) { if (v != null) setState(() => _motion = v); },
        ),
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(onPressed: busy || i == 0 ? null : () => _move(-1), icon: const Icon(Icons.arrow_back, size: 16), label: const Text('Move earlier')),
          OutlinedButton.icon(onPressed: busy || i == scenes.length - 1 ? null : () => _move(1), icon: const Icon(Icons.arrow_forward, size: 16), label: const Text('Move later')),
          OutlinedButton.icon(onPressed: busy ? null : _duplicate, icon: const Icon(Icons.copy_all_outlined, size: 16), label: const Text('Duplicate')),
          OutlinedButton.icon(onPressed: busy || scenes.length <= 3 ? null : _delete, icon: const Icon(Icons.delete_outline, size: 16), label: const Text('Delete')),
        ]),
        const SizedBox(height: 8),
        Text('Space plays and pauses. Left and right arrows move between scenes.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      ],
      const SizedBox(height: 8),
      ExpansionTile(
        tilePadding: EdgeInsets.zero,
        childrenPadding: const EdgeInsets.only(top: 8),
        shape: const Border(),
        title: const Text('Title, opening line and ending'),
        children: [
          TextField(controller: _title, decoration: const InputDecoration(labelText: 'Video title', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _hook, maxLines: null, decoration: const InputDecoration(labelText: 'Opening line', border: OutlineInputBorder())),
          const SizedBox(height: 10),
          TextField(controller: _ending, maxLines: null, decoration: const InputDecoration(labelText: 'Ending', border: OutlineInputBorder())),
        ],
      ),
    ]);
  }
}

class _NoPicture extends StatelessWidget {
  const _NoPicture();
  @override
  Widget build(BuildContext context) => ColoredBox(
        color: Theme.of(context).colorScheme.surfaceContainerHighest,
        child: const Center(child: Padding(padding: EdgeInsets.all(12), child: Text('No picture yet', textAlign: TextAlign.center))),
      );
}
