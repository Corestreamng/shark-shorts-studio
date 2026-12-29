import 'dart:convert';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../state.dart';
import '../../widgets/common.dart';
import '../create_short_page.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../../widgets/storyboard_card.dart';
import '../sheets.dart';
import 'scene_studio.dart';
import 'review_card.dart';
import '../style_picker.dart';
import '../pace_card.dart' show kokoroLabel;
import '../../widgets/sample_player.dart';
import '../../widgets/conversation_options.dart';

const motions = ['push-in', 'pull-out', 'pan-left', 'pan-right', 'rise', 'static'];
const motionLabels = {'push-in': 'Slow zoom in', 'pull-out': 'Slow zoom out', 'pan-left': 'Glide left', 'pan-right': 'Glide right', 'rise': 'Rise', 'static': 'Hold still'};
const _speakerPalette = [Color(0xFFFB7185), Color(0xFF4ADE80), Color(0xFF38BDF8), Color(0xFFFBBF24)];

class _LineEdit {
  _LineEdit(this.speaker, this.text);
  String speaker;
  final TextEditingController text;
}

class ScriptStep extends StatefulWidget {
  const ScriptStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  State<ScriptStep> createState() => _ScriptStepState();
}

class _ScriptStepState extends State<ScriptStep> {
  String _view = 'storyboard'; // all | storyboard | cast | review
  bool _viewInitialized = false;
  final Map<String, TextEditingController> c = {};
  final Map<String, String> motion = {};
  String sig = '';
  final List<String> lockIds = [];
  final Map<String, Set<String>> uses = {};
  final List<String> castIds = [];
  final Map<String, String> castRole = {};
  final Map<String, String> castKokoro = {};
  final Map<String, List<_LineEdit>> sceneLines = {};
  final SampleAudioPlayer _castPlayer = SampleAudioPlayer();
  List<String> kokoroVoices = const [];
  String? auditioningId;
  int _auditionSeq = 0;
  String? kokoroVoicesError;
  String _serverStrippedSig = '';
  Json? server;
  bool saving = false;
  AppState? _app;
  bool? _proSeen;
  final Map<String, GlobalKey> _sceneKeys = {};

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final pro = Scope.of(context).proMode;
    if (!_viewInitialized || pro != _proSeen) {
      _viewInitialized = true;
      _proSeen = pro;
      _view = pro ? 'all' : 'storyboard';
    }
    _app = Scope.read(context)
      ..hasEdits = (() => mounted && dirty)
      ..saveEdits = save;
  }

  @override
  void initState() {
    super.initState();
    _loadVoices();
  }

  @override
  void dispose() {
    _app?.hasEdits = null;
    _app?.saveEdits = null;
    _castPlayer.dispose();
    for (final x in c.values) { x.dispose(); }
    for (final ls in sceneLines.values) { for (final l in ls) { l.text.dispose(); } }
    super.dispose();
  }

  Future<void> _loadVoices() async {
    try {
      final st = await Scope.read(context).api!.settings();
      final list = (((st['kokoro'] as Json?)?['voices'] as List?) ?? const []).cast<String>();
      if (mounted) setState(() { kokoroVoices = list; kokoroVoicesError = null; });
    } on ApiException catch (e) {
      if (mounted) setState(() => kokoroVoicesError = e.message);
    }
  }

  TextEditingController ctl(String k, String v) => c.putIfAbsent(k, () => TextEditingController(text: v)..addListener(() => setState(() {})));

  /// Rebuild controllers from the server copy (only when there are no unsaved edits).
  void _load(Json script) {
    for (final x in c.values) { x.dispose(); }
    for (final ls in sceneLines.values) { for (final l in ls) { l.text.dispose(); } }
    c.clear();
    motion.clear();
    lockIds.clear();
    uses.clear();
    castIds.clear();
    castRole.clear();
    castKokoro.clear();
    sceneLines.clear();
    server = jsonDecode(jsonEncode(script)) as Json;
    sig = jsonEncode(script);
    final cast = ((script['cast'] as List?) ?? []).cast<Json>();
    for (final ch in cast) {
      final cid = '${ch['id']}';
      castIds.add(cid);
      ctl('cast.$cid.name', '${ch['name'] ?? cid}');
      ctl('cast.$cid.persona', '${ch['persona'] ?? ''}');
      castRole[cid] = '${ch['voice'] ?? 'male'}';
      castKokoro[cid] = '${ch['kokoroVoice'] ?? ''}';
    }
    final locks = ((script['locks'] as List?) ?? []).cast<Json>();
    for (final l in locks) {
      lockIds.add('${l['id']}');
      ctl('lock.${l['id']}.label', '${l['label']}');
      ctl('lock.${l['id']}.phrase', '${l['phrase']}');
    }
    // Normalise `uses` to lock order so reordering by the model never looks like an edit.
    for (final sc in (server!['scenes'] as List).cast<Json>()) {
      final u = (((sc['visual'] as Json)['uses'] as List?) ?? []).map((e) => '$e').toSet();
      uses['${sc['id']}'] = u;
      final ordered = lockIds.where(u.contains).toList();
      if (ordered.isEmpty) { (sc['visual'] as Json).remove('uses'); } else { (sc['visual'] as Json)['uses'] = ordered; }
    }
    ctl('title', '${script['title']}');
    ctl('hook', '${script['hook']}');
    ctl('cta', '${script['cta']}');
    for (final sc in (script['scenes'] as List).cast<Json>()) {
      final id = '${sc['id']}';
      ctl('$id.narration', '${sc['narration']}');
      ctl('$id.onScreen', '${sc['onScreen'] ?? ''}');
      ctl('$id.prompt', '${(sc['visual'] as Json)['prompt']}');
      motion[id] = '${(sc['visual'] as Json)['motion'] ?? 'push-in'}';
      final rawLines = ((sc['lines'] as List?) ?? []).cast<Json>();
      if (rawLines.isNotEmpty) {
        sceneLines[id] = [
          for (final ln in rawLines)
            _LineEdit('${ln['speaker'] ?? 'narrator'}', TextEditingController(text: '${ln['text'] ?? ''}')..addListener(() => _syncSceneNarration(id))),
        ];
      }
    }
    // Compare with what this editor would send, so tidying it does (a trimmed space, a filled-in default) is never "unsaved".
    _serverStrippedSig = jsonEncode(_stripNulls(_draft()));
  }

  void _syncSceneNarration(String id) {
    final ls = sceneLines[id];
    if (ls != null && ls.isNotEmpty && c.containsKey('$id.narration')) {
      final joined = ls.map((l) => l.text.text.trim()).where((t) => t.isNotEmpty).join(' ');
      if (c['$id.narration']!.text != joined) c['$id.narration']!.text = joined;
    }
    setState(() {});
  }

  Json _draft() {
    final d = jsonDecode(jsonEncode(server)) as Json;
    d['title'] = c['title']!.text.trim();
    d['hook'] = c['hook']!.text.trim();
    d['cta'] = c['cta']!.text.trim();
    final prevCast = {for (final ch in ((server?['cast'] as List?) ?? []).cast<Json>()) '${ch['id']}': ch};
    if (castIds.isEmpty) {
      d.remove('cast');
    } else {
      d['cast'] = [
        for (final id in castIds)
          {
            ...?(prevCast[id]),
            'id': id,
            'name': c['cast.$id.name']!.text.trim().isEmpty ? id : c['cast.$id.name']!.text.trim(),
            'voice': castRole[id] ?? 'male',
            if ((c['cast.$id.persona']?.text.trim() ?? '').isNotEmpty) 'persona': c['cast.$id.persona']!.text.trim(),
            if ((castKokoro[id] ?? '').isNotEmpty) 'kokoroVoice': castKokoro[id]!,
          }..removeWhere((k, v) => (k == 'kokoroVoice' || k == 'persona') && (v == null || '$v'.trim().isEmpty)),
      ];
    }
    if (lockIds.isEmpty) {
      d.remove('locks');
    } else {
      d['locks'] = [for (final id in lockIds) {'id': id, 'label': c['lock.$id.label']!.text.trim(), 'phrase': c['lock.$id.phrase']!.text.trim()}];
    }
    for (final sc in (d['scenes'] as List).cast<Json>()) {
      final id = '${sc['id']}';
      final used = lockIds.where((l) => uses[id]?.contains(l) ?? false).toList();
      if (used.isEmpty) { (sc['visual'] as Json).remove('uses'); } else { (sc['visual'] as Json)['uses'] = used; }
      final ls = sceneLines[id];
      if (ls != null && ls.isNotEmpty) {
        final built = [for (final ln in ls) if (ln.text.text.trim().isNotEmpty) {'speaker': ln.speaker, 'text': ln.text.text.trim()}];
        if (built.isNotEmpty) {
          sc['lines'] = built;
          sc['narration'] = built.map((x) => '${x['text']}').join(' ');
        } else {
          sc.remove('lines');
          sc['narration'] = c['$id.narration']!.text.trim();
        }
      } else {
        sc.remove('lines');
        sc['narration'] = c['$id.narration']!.text.trim();
      }
      final os = c['$id.onScreen']!.text.trim();
      if (os.isEmpty) { sc.remove('onScreen'); } else { sc['onScreen'] = os; }
      (sc['visual'] as Json)['prompt'] = c['$id.prompt']!.text.trim();
      (sc['visual'] as Json)['motion'] = motion[id];
    }
    return d;
  }

  bool get dirty => server != null && jsonEncode(_stripNulls(_draft())) != _serverStrippedSig;
  dynamic _stripNulls(dynamic v) => v is Map ? {for (final e in v.entries.where((e) => e.value != null)) e.key: _stripNulls(e.value)} : v is List ? v.map(_stripNulls).toList() : v;

  Future<bool> save({String reason = 'edited in app'}) async {
    final s = Scope.read(context);
    setState(() => saving = true);
    try {
      final r = await s.api!.saveScript(s.slug!, _draft(), reason);
      await s.reload();
      // What was saved is now the baseline, so the save bar goes away.
      final saved = s.project?['script'] as Json?;
      if (mounted && saved != null) setState(() => _load(saved));
      final n = (((r['plan'] as Json)['stale']) as List).length;
      if (mounted) toast(context, n == 0 ? 'Saved' : 'Saved. $n part${n == 1 ? '' : 's'} of your video will be made again.');
      return true;
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
      return false;
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> aiEdit({List<String> scenes = const [], String initial = '', bool allowGlobal = false, String? title}) async {
    if (dirty && !await save()) return;
    if (!mounted) return;
    // ignore: use_build_context_synchronously
    await showSheet(context, (_) => ReviseSheet(scenes: scenes, initial: initial, allowGlobal: allowGlobal, title: title ?? 'Edit with AI'));
  }

  void addLock() {
    var n = lockIds.length + 1;
    while (lockIds.contains('lock$n')) { n++; }
    final id = 'lock$n';
    setState(() {
      lockIds.add(id);
      ctl('lock.$id.label', 'New character');
      ctl('lock.$id.phrase', '');
    });
  }

  void removeLock(String id) => setState(() {
        lockIds.remove(id);
        c.remove('lock.$id.label')?.dispose();
        c.remove('lock.$id.phrase')?.dispose();
        for (final u in uses.values) { u.remove(id); }
      });

  void addCastMember() {
    var n = castIds.length + 1;
    while (castIds.contains('speaker$n')) { n++; }
    final id = 'speaker$n';
    setState(() {
      castIds.add(id);
      ctl('cast.$id.name', 'Speaker $n');
      ctl('cast.$id.persona', '');
      castRole[id] = n.isOdd ? 'male' : 'female';
      castKokoro[id] = kokoroVoices.isNotEmpty ? kokoroVoices[castIds.length % kokoroVoices.length] : '';
    });
  }

  void removeCastMember(String id) => setState(() {
        castIds.remove(id);
        c.remove('cast.$id.name')?.dispose();
        c.remove('cast.$id.persona')?.dispose();
        castRole.remove(id);
        castKokoro.remove(id);
        for (final ls in sceneLines.values) {
          for (final l in ls) { if (l.speaker == id) l.speaker = 'narrator'; }
        }
      });

  Future<void> auditionSpeaker(String id) async {
    final s = Scope.read(context);
    if (s.api == null || s.slug == null) return;
    setState(() => auditioningId = id);
    try {
      final customVoice = (castKokoro[id] ?? '').isEmpty ? null : castKokoro[id];
      final sampleText = sceneLines.values.expand((x) => x).where((l) => l.speaker == id && l.text.text.trim().isNotEmpty).map((l) => l.text.text.trim()).firstOrNull;
      final r = await s.api!.previewCastVoice(s.slug!, id, voice: customVoice, text: sampleText);
      await _castPlayer.playUrl(s.api!.mediaUrl('${r['audio']}', ++_auditionSeq));
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } catch (e) {
      if (mounted) toast(context, 'Could not preview voice. $e', error: true);
    } finally {
      if (mounted) setState(() => auditioningId = null);
    }
  }

  void tagSceneWithSpeaker(String sceneId, String speaker) {
    final txt = c['$sceneId.narration']!.text.trim();
    setState(() {
      sceneLines.putIfAbsent(sceneId, () => []);
      if (sceneLines[sceneId]!.isEmpty) {
        sceneLines[sceneId]!.add(_LineEdit(speaker, TextEditingController(text: txt)..addListener(() => _syncSceneNarration(sceneId))));
      } else {
        for (final l in sceneLines[sceneId]!) { l.speaker = speaker; }
      }
      _syncSceneNarration(sceneId);
    });
  }

  void addDialogueLine(String sceneId) {
    final nextSpeaker = () {
      final ls = sceneLines[sceneId] ?? const [];
      if (ls.isEmpty) return castIds.isNotEmpty ? castIds.first : 'narrator';
      if (castIds.length >= 2) {
        final idx = castIds.indexOf(ls.last.speaker);
        return castIds[(idx + 1) % castIds.length];
      }
      return castIds.isNotEmpty ? castIds.first : 'narrator';
    }();
    setState(() {
      final list = sceneLines.putIfAbsent(sceneId, () => []);
      if (list.isEmpty && c['$sceneId.narration']!.text.trim().isNotEmpty) {
        list.add(_LineEdit(castIds.isNotEmpty ? castIds.first : 'narrator', TextEditingController(text: c['$sceneId.narration']!.text.trim())..addListener(() => _syncSceneNarration(sceneId))));
      }
      list.add(_LineEdit(nextSpeaker, TextEditingController()..addListener(() => _syncSceneNarration(sceneId))));
      _syncSceneNarration(sceneId);
    });
  }

  void removeDialogueLine(String sceneId, int idx) {
    setState(() {
      final list = sceneLines[sceneId];
      if (list == null || idx < 0 || idx >= list.length) return;
      list[idx].text.dispose();
      list.removeAt(idx);
      if (list.isEmpty) sceneLines.remove(sceneId);
      _syncSceneNarration(sceneId);
    });
  }

  void clearDialogueLines(String sceneId) {
    setState(() {
      final list = sceneLines.remove(sceneId);
      if (list != null) { for (final l in list) { l.text.dispose(); } }
    });
  }

  Json? node(String id) => Scope.read(context).nodes.cast<Json?>().firstWhere((n) => n!['id'] == id, orElse: () => null);

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final script = p['script'] as Json?;
    if (script != null && jsonEncode(script) != sig && (server == null || !dirty)) {
      WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted) setState(() => _load(script)); });
    }
    final changedUnderneath = script != null && server != null && jsonEncode(script) != sig && dirty;
    final wanted = s.focusScene;
    if (wanted != null && server != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted || s.focusScene != wanted) return;
        s.focusScene = null;
        setState(() => _view = wanted == 'review' ? 'review' : 'storyboard');
        WidgetsBinding.instance.addPostFrameCallback((_) {
          final at = _sceneKeys[wanted]?.currentContext;
          if (at != null) Scrollable.ensureVisible(at, duration: const Duration(milliseconds: 300), alignment: .05);
        });
      });
    }
    return Stack(children: [
      ListView(padding: const EdgeInsets.only(bottom: 120), children: [
        Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          StepGuide(step: StepId.script, go: widget.go, checklist: script == null),
          const SizedBox(height: 10),
          if (changedUnderneath) ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  const Icon(Icons.warning_amber, color: Palette.warn),
                  const Text('The script changed while you were typing. Saving keeps your version instead.'),
                  TextButton(onPressed: () => setState(() => _load(script)), child: const Text('Load the new one')),
                ]),
              ),
            ),
            const SizedBox(height: 10),
          ],
          if (s.proMode && script != null && p['checklist']?['estimate'] is Map) ...[
            StoryboardCard(scenes: (script['scenes'] as List).cast<Json>(), estimate: p['checklist']['estimate'] as Json),
            const SizedBox(height: 10),
          ],
          if (script == null)
            _Write(
              topic: '${(p['brief'] as Json)['topic']}',
              artStyle: p['artStyle'] as Json?,
              conversation: ((p['brief'] as Json)['conversation'] as Json?) ?? const {'addressByName': true, 'characterDepth': true},
              kokoroVoices: kokoroVoices,
              onSaveConversation: (conv) async {
                await s.api?.setConversation(s.slug!, conv);
                await s.reload();
              },
            )
          else ..._editor(context, script, s),
          if (script != null) ...[const SizedBox(height: 8), StepChecklist(step: StepId.script, go: widget.go)],
        ])),
      ]),
      if (dirty)
        Positioned(
          left: 0,
          right: 0,
          bottom: 0,
          child: _SaveBar(
            saving: saving,
            words: _totalWords(script),
            target: ((p['checklist']?['estimate'] as Json?)?['target'] as List?)?.cast<num>(),
            onSave: save,
            onDiscard: () => setState(() => _load(script ?? server!)),
          ),
        ),
    ]);
  }

  List<Widget> _editor(BuildContext context, Json script, AppState s) {
    final t = Theme.of(context);
    final scenes = (server?['scenes'] as List?)?.cast<Json>() ?? const [];
    if (server == null) return const [Center(child: CircularProgressIndicator())];
    final hist = ((s.project!['history'] as List?) ?? []).length;
    final showReview = _view == 'all' || _view == 'review';
    final showBoard = _view == 'all' || _view == 'storyboard';
    final showCast = _view == 'cast' || (_view == 'all' && castIds.isNotEmpty) || (_view == 'all' && s.proMode);
    final showLocks = _view == 'cast' || (_view == 'all' && s.proMode);
    return [
      Row(children: [
        Expanded(child: FilledButton.tonalIcon(onPressed: () => aiEdit(allowGlobal: true), icon: const Icon(Icons.auto_fix_high), label: const Text('Edit with AI'))),
        const SizedBox(width: 8),
        if (MediaQuery.sizeOf(context).width < 500)
          IconButton.outlined(tooltip: 'History', onPressed: () => showSheet(context, (_) => const HistorySheet()), icon: const Icon(Icons.history))
        else
          OutlinedButton.icon(onPressed: () => showSheet(context, (_) => const HistorySheet()), icon: const Icon(Icons.history), label: Text(hist > 1 ? 'History ($hist)' : 'History')),
      ]),
      const SizedBox(height: 10),
      if (!s.proMode && _view == 'review') Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: () => setState(() => _view = 'storyboard'), icon: const Icon(Icons.arrow_back, size: 18), label: const Text('Back to the script'))),
      if (s.proMode) SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [
          for (final v in const [('all', 'All'), ('storyboard', 'Storyboard'), ('cast', 'Cast & Locks'), ('review', 'Review & Facts')])
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: ChoiceChip(
                label: Text(v.$2),
                selected: _view == v.$1,
                onSelected: (_) => setState(() => _view = v.$1),
              ),
            ),
        ]),
      ),
      const SizedBox(height: 10),
      Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
        const StyleChip(),
        ActionChip(
          avatar: const Icon(Icons.tune, size: 16),
          label: const Text('Change the idea or look'),
          onPressed: () {
            final app = Scope.read(context);
            final proj = app.project;
            Navigator.push(
              context,
              MaterialPageRoute(
                builder: (_) => CreateShortPage(
                  editSlug: app.slug,
                  initialBrief: proj?['brief'] as Json?,
                  initialStyle: proj?['style'] as String?,
                  initialFormat: formatIdOf(proj?['format']),
                ),
              ),
            );
          },
        ),
      ]),
      const SizedBox(height: 12),
      if (showBoard && _view != 'review' && ((s.review?['issues'] as List?)?.isNotEmpty ?? false)) ...[
        Card(
          child: ListTile(
            leading: const Icon(Icons.fact_check_outlined, color: Palette.warn),
            title: Text('${(s.review!['issues'] as List).length} thing${(s.review!['issues'] as List).length == 1 ? '' : 's'} you could improve'),
            trailing: TextButton(onPressed: () => setState(() => _view = 'review'), child: const Text('See them')),
          ),
        ),
        const SizedBox(height: 12),
      ],
      if (showBoard) ...[
        Section(
          title: 'Hook & title',
          help: 'The first 3 seconds decide whether people stay. State the payoff or a surprise — never "hey guys".',
          trailing: Pill('${_words(c['hook']!.text)} words', color: _words(c['hook']!.text) <= 10 ? Palette.ok : Palette.warn),
          child: Column(children: [
            TextField(controller: c['hook'], maxLines: null, decoration: const InputDecoration(labelText: 'Hook (spoken first)')),
            const SizedBox(height: 12),
            TextField(controller: c['title'], decoration: const InputDecoration(labelText: 'Video title')),
          ]),
        ),
        const SizedBox(height: 12),
      ],
      if (showBoard) ...[
        for (final (n, sc) in scenes.indexed) ...[
          _SceneCard(
            key: _sceneKeys.putIfAbsent('${sc['id']}', () => GlobalKey()),
            number: n + 1,
            pro: s.proMode,
            thumb: ((s.project!['frames'] as List?) ?? const []).contains(sc['id']) ? s.api!.frameUrl(s.slug!, '${sc['id']}', s.mediaVersion) : null,
            onHear: node('voice:${sc['id']}')?['status'] == 'fresh' ? () => _castPlayer.playUrl(s.api!.voiceClipUrl(s.slug!, '${sc['id']}', ++_auditionSeq)) : null,
            onPicture: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SceneStudio(sceneId: '${sc['id']}'))),
            sc: sc, c: c, motion: motion, node: node, lockIds: lockIds, uses: uses['${sc['id']}'] ?? <String>{},
            castIds: castIds, lines: sceneLines['${sc['id']}'] ?? const [],
            onToggleLock: (l, on) => setState(() { final u = uses.putIfAbsent('${sc['id']}', () => <String>{}); on ? u.add(l) : u.remove(l); }),
            onMotion: (v) => setState(() => motion['${sc['id']}'] = v),
            onAddLine: () => addDialogueLine('${sc['id']}'),
            onRemoveLine: (idx) => removeDialogueLine('${sc['id']}', idx),
            onLineSpeaker: (idx, sp) => setState(() { sceneLines['${sc['id']}']![idx].speaker = sp; }),
            onTagAll: (sp) => tagSceneWithSpeaker('${sc['id']}', sp),
            onClearLines: () => clearDialogueLines('${sc['id']}'),
            onAi: () => aiEdit(scenes: ['${sc['id']}'], title: 'Edit scene ${n + 1}'),
          ),
          const SizedBox(height: 12),
        ],
        Section(
          title: 'Ending',
          help: 'End with one question, or a line that loops back to the hook. Avoid "like and subscribe".',
          child: TextField(controller: c['cta'], maxLines: null, decoration: const InputDecoration(labelText: 'Call to action')),
        ),
        const SizedBox(height: 12),
      ],
      if (showLocks) ...[
        _LocksSection(
          ids: lockIds, c: c,
          needed: (server?['format'] ?? '') != 'howto',
          onAdd: addLock, onRemove: removeLock,
        ),
        const SizedBox(height: 12),
      ],
      if (showCast && kokoroVoicesError != null) ...[
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Row(children: [
            const Icon(Icons.warning_amber_rounded, color: Palette.warn, size: 18),
            const SizedBox(width: 8),
            Expanded(child: Text('Could not load voice list: $kokoroVoicesError', style: t.textTheme.bodySmall)),
            TextButton(onPressed: _loadVoices, child: const Text('Retry')),
          ]),
        ),
      ],
      if (showCast) ...[
        _CastSection(
          castIds: castIds, c: c, roles: castRole, kokoro: castKokoro,
          voices: kokoroVoices, auditioningId: auditioningId,
          onAdd: addCastMember, onRemove: removeCastMember, onHear: auditionSpeaker,
          onRole: (id, r) => setState(() => castRole[id] = r),
          onKokoro: (id, v) => setState(() => castKokoro[id] = v),
        ),
        const SizedBox(height: 12),
      ],
      if (s.proMode && showCast) ...[
        ConversationOptionsCard(
          value: ((s.project?['brief'] as Json?)?['conversation'] as Json?) ?? const {'addressByName': true, 'characterDepth': true},
          artStyle: s.project?['artStyle'] as Json?,
          kokoroVoices: kokoroVoices,
          initiallyExpanded: false,
          onChanged: (conv) async {
            await s.api?.setConversation(s.slug!, conv);
            await s.reload();
          },
        ),
        const SizedBox(height: 12),
      ],
      if (showReview) ...[
        ReviewCard(onFix: (scenes, instruction, allowGlobal, title) => aiEdit(scenes: scenes, initial: instruction, allowGlobal: allowGlobal, title: title)),
        if (_view == 'all' || _view == 'review') ...[
          const PolishCard(),
          if (s.variants.isNotEmpty) ...[const SizedBox(height: 12), const VersionsCard()],
        ],
        const SizedBox(height: 12),
      ],
      Center(child: TextButton.icon(
        onPressed: () async {
          final ok = await showDialog<bool>(context: context, builder: (d) => AlertDialog(
            title: const Text('Write a new script?'),
            content: const Text('The AI writes a fresh script for this topic. Your current script stays in History.'),
            actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Rewrite'))],
          ));
          if (ok == true && context.mounted) runStage(context, 'script');
        },
        icon: const Icon(Icons.refresh), label: const Text('Rewrite whole script'),
      )),
    ];
  }

  int _words(String x) => x.trim().isEmpty ? 0 : x.trim().split(RegExp(r'\s+')).length;

  int _totalWords(Json? script) {
    final scenes = (script?['scenes'] as List?)?.cast<Json>() ?? const [];
    var total = 0;
    for (final sc in scenes) {
      final id = '${sc['id']}';
      final lines = sceneLines[id] ?? const [];
      if (lines.isNotEmpty) {
        for (final l in lines) { total += _words(l.text.text); }
      } else {
        total += _words(c['$id.narration']?.text ?? '${sc['narration'] ?? ''}');
      }
    }
    return total;
  }
}

class _Write extends StatefulWidget {
  const _Write({required this.topic, this.artStyle, required this.conversation, required this.kokoroVoices, required this.onSaveConversation});
  final String topic;
  final Json? artStyle;
  final Json conversation;
  final List<String> kokoroVoices;
  final Future<void> Function(Json) onSaveConversation;

  @override
  State<_Write> createState() => _WriteState();
}

class _WriteState extends State<_Write> {
  late Json _conv = Map<String, dynamic>.from(widget.conversation);

  @override
  void didUpdateWidget(covariant _Write oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (jsonEncode(oldWidget.conversation) != jsonEncode(widget.conversation)) {
      _conv = Map<String, dynamic>.from(widget.conversation);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final resolved = (s.health?['doctor'] as Json?)?['resolved'] as Json?;
    final llm = '${resolved?['llm'] ?? 'none'}';
    final job = s.job;
    final jobLog = ((job?['log'] as List?) ?? []).cast<String>();
    final jobErr = job?['state'] == 'error' ? '${job?['error'] ?? 'Script creation failed'}' : null;
    final showLogs = !s.isSaas && (s.busy || jobErr != null || (job?['stage'] == 'script' && jobLog.isNotEmpty));
    final showSaasProgress = s.isSaas && s.busy && jobLog.isNotEmpty;

    return Section(
      title: 'Topic',
      help: 'The writer follows the proven structure for this format: strong hook, one idea per scene, a loopable ending.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(widget.topic, style: t.textTheme.titleMedium),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 6, children: [
          ActionChip(
            avatar: const Icon(Icons.tune, size: 16),
            label: const Text('Change the idea or look'),
            onPressed: () {
              final proj = s.project;
              Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => CreateShortPage(
                    editSlug: s.slug,
                    initialBrief: proj?['brief'] as Json?,
                    initialStyle: proj?['style'] as String?,
                    initialFormat: formatIdOf(proj?['format']),
                  ),
                ),
              );
            },
          ),
        ]),
        if (s.proMode) ...[
          const SizedBox(height: 14),
          ConversationOptionsCard(
            value: _conv,
            artStyle: widget.artStyle,
            kokoroVoices: widget.kokoroVoices,
            initiallyExpanded: false,
            onChanged: (next) {
              setState(() => _conv = next);
              widget.onSaveConversation(next);
            },
          ),
        ],
        const SizedBox(height: 14),
        if (s.busy) ...[
          const Text('Writing…'),
          const SizedBox(height: 10),
        ] else ...[
          FilledButton.icon(
            onPressed: () => runStage(context, 'script'),
            icon: const Icon(Icons.auto_awesome),
            label: Text(jobErr != null ? 'Try writing script again' : 'Write my script'),
          ),
          if (showLogs) const SizedBox(height: 12),
        ],
        if (showLogs) LogPanel(jobLog, error: jobErr, title: jobErr != null ? 'Script creation failed' : 'Script writer logs'),
        if (s.isSaas && jobErr != null)
          Padding(
            padding: const EdgeInsets.only(top: 4),
            child: Text(jobErr, style: const TextStyle(color: Palette.bad, fontWeight: FontWeight.w600)),
          ),
        if (showSaasProgress)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: t.colorScheme.surfaceContainerHighest.withValues(alpha: .5), borderRadius: BorderRadius.circular(12)),
            child: Text(jobLog.last, style: t.textTheme.bodyMedium),
          ),
        const SizedBox(height: 10),
        Text(
          llm == 'none'
              ? 'No AI writer is connected yet. Open Settings to connect one.'
              : s.proMode ? 'Written with $llm' : 'The AI writer is ready.',
          style: t.textTheme.bodySmall?.copyWith(color: llm == 'none' ? Palette.bad : t.colorScheme.onSurfaceVariant),
        ),
      ]),
    );
  }
}

class _SceneCard extends StatelessWidget {
  const _SceneCard({
    super.key, required this.number, required this.pro, this.thumb, this.onHear, required this.onPicture,
    required this.sc, required this.c, required this.motion, required this.node, required this.onMotion, required this.onAi,
    required this.lockIds, required this.uses, required this.onToggleLock,
    required this.castIds, required this.lines, required this.onAddLine, required this.onRemoveLine,
    required this.onLineSpeaker, required this.onTagAll, required this.onClearLines,
  });
  final int number;
  /// Pro shows every control; Simple keeps the words up front and tucks the rest away.
  final bool pro;
  final String? thumb;
  final VoidCallback? onHear;
  final VoidCallback onPicture;
  final List<String> lockIds;
  final Set<String> uses;
  final void Function(String, bool) onToggleLock;
  final Json sc;
  final Map<String, TextEditingController> c;
  final Map<String, String> motion;
  final Json? Function(String) node;
  final void Function(String) onMotion;
  final VoidCallback onAi;
  final List<String> castIds;
  final List<_LineEdit> lines;
  final VoidCallback onAddLine;
  final void Function(int) onRemoveLine;
  final void Function(int, String) onLineSpeaker;
  final void Function(String) onTagAll;
  final VoidCallback onClearLines;

  Color _colorFor(String speaker) {
    if (speaker == 'narrator') return const Color(0xFF94A3B8);
    final idx = castIds.indexOf(speaker);
    return _speakerPalette[(idx < 0 ? 0 : idx) % _speakerPalette.length];
  }

  String _nameFor(String speaker) {
    if (speaker == 'narrator') return 'Narrator';
    final typed = c['cast.$speaker.name']?.text.trim();
    return typed != null && typed.isNotEmpty ? typed : speaker;
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final id = '${sc['id']}';
    final words = c['$id.narration']!.text.trim().isEmpty ? 0 : c['$id.narration']!.text.trim().split(RegExp(r'\s+')).length;
    final voice = node('voice:$id');
    final needs = voice != null && (voice['status'] == 'stale' || voice['status'] == 'missing');
    final speakers = ['narrator', ...castIds];
    return Section(
      title: 'Scene $number',
      trailing: Row(mainAxisSize: MainAxisSize.min, children: [
        if (lines.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: Pill('${lines.length} turn${lines.length == 1 ? '' : 's'}', color: Palette.seafoam),
          ),
        if (pro && needs) Tooltip(message: ((voice['reasons'] as List?)?.join(' ')) ?? '', child: const Pill('voice to update', color: Palette.warn, icon: Icons.sync_problem)),
        if (onHear != null) IconButton(tooltip: 'Play this line', onPressed: onHear, icon: const Icon(Icons.play_arrow)),
        if (!pro) IconButton(tooltip: 'Picture for this scene', onPressed: onPicture, icon: const Icon(Icons.image_outlined)),
        IconButton(tooltip: 'Edit this scene with AI', onPressed: onAi, icon: const Icon(Icons.auto_fix_high)),
      ]),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (lines.isNotEmpty) ...[
          Row(children: [
            Expanded(child: Text('Conversation dialogue', style: t.textTheme.labelMedium?.copyWith(color: t.colorScheme.onSurfaceVariant), overflow: TextOverflow.ellipsis)),
            const SizedBox(width: 8),
            TextButton.icon(
              style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
              onPressed: onClearLines,
              icon: const Icon(Icons.notes, size: 16),
              label: const Text('Single text'),
            ),
          ]),
          for (var li = 0; li < lines.length; li++) ...[
            Container(
              margin: const EdgeInsets.only(bottom: 8),
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: _colorFor(lines[li].speaker).withValues(alpha: .08),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: _colorFor(lines[li].speaker).withValues(alpha: .4)),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Container(width: 10, height: 10, decoration: BoxDecoration(color: _colorFor(lines[li].speaker), shape: BoxShape.circle)),
                  const SizedBox(width: 8),
                  DropdownButton<String>(
                    value: speakers.contains(lines[li].speaker) ? lines[li].speaker : 'narrator',
                    isDense: true,
                    underline: const SizedBox.shrink(),
                    items: [for (final sp in speakers) DropdownMenuItem(value: sp, child: Text(_nameFor(sp), style: const TextStyle(fontWeight: FontWeight.w700)))],
                    onChanged: (v) { if (v != null) onLineSpeaker(li, v); },
                  ),
                  const Spacer(),
                  IconButton(tooltip: 'Remove line', visualDensity: VisualDensity.compact, onPressed: () => onRemoveLine(li), icon: const Icon(Icons.close, size: 18)),
                ]),
                TextField(controller: lines[li].text, maxLines: null, decoration: const InputDecoration(isDense: true, border: InputBorder.none, hintText: 'Spoken line…')),
              ]),
            ),
          ],
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(onPressed: onAddLine, icon: const Icon(Icons.add_comment_outlined, size: 16), label: const Text('Add spoken line')),
          ),
          const SizedBox(height: 6),
          Text('$words words · ~${(words / 2.7).toStringAsFixed(1)}s spoken', style: t.textTheme.bodySmall?.copyWith(color: words > 26 ? Palette.warn : t.colorScheme.onSurfaceVariant)),
        ] else ...[
          TextField(
            controller: c['$id.narration'],
            maxLines: null,
            minLines: 2,
            decoration: InputDecoration(labelText: 'Narration', helperText: '$words words · ~${(words / 2.7).toStringAsFixed(1)}s spoken', helperStyle: TextStyle(color: words > 26 ? Palette.warn : null)),
          ),
          if (castIds.isNotEmpty) ...[
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('Tag speaker:', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
              for (final cid in castIds)
                ActionChip(
                  avatar: CircleAvatar(radius: 5, backgroundColor: _colorFor(cid)),
                  label: Text(_nameFor(cid)),
                  onPressed: () => onTagAll(cid),
                ),
              ActionChip(avatar: const Icon(Icons.forum_outlined, size: 15), label: const Text('Split dialogue'), onPressed: onAddLine),
            ]),
          ],
        ],
        if (pro) ..._details(context, id) else
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (thumb != null) Padding(padding: const EdgeInsets.only(right: 10, top: 8), child: InkWell(onTap: onPicture, child: ClipRRect(borderRadius: BorderRadius.circular(8), child: Image.network(thumb!, height: 80, errorBuilder: (_, _, _) => const SizedBox.shrink())))),
            Expanded(
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                shape: const Border(),
                maintainState: true,
                title: const Text('On-screen text and picture idea'),
                children: _details(context, id),
              ),
            ),
          ]),
      ]),
    );
  }

  List<Widget> _details(BuildContext context, String id) {
    final t = Theme.of(context);
    return [
        const SizedBox(height: 12),
        TextField(controller: c['$id.onScreen'], decoration: const InputDecoration(labelText: 'Big on-screen text (optional)')),
        const SizedBox(height: 12),
        TextField(controller: c['$id.prompt'], maxLines: null, decoration: const InputDecoration(labelText: 'Picture — what the viewer sees')),
        const SizedBox(height: 12),
        if (pro && lockIds.isNotEmpty) ...[
          Align(alignment: Alignment.centerLeft, child: Text('Who/what is in this picture', style: t.textTheme.labelMedium?.copyWith(color: t.colorScheme.onSurfaceVariant))),
          const SizedBox(height: 4),
          Align(alignment: Alignment.centerLeft, child: Wrap(spacing: 8, runSpacing: 4, children: [
            for (final l in lockIds) FilterChip(label: Text(c['lock.$l.label']?.text ?? l), selected: uses.contains(l), onSelected: (v) => onToggleLock(l, v)),
          ])),
          const SizedBox(height: 12),
        ],
        if (pro) DropdownButtonFormField<String>(
          initialValue: motions.contains(motion[id]) ? motion[id] : 'push-in',
          decoration: const InputDecoration(labelText: 'Camera motion'),
          items: [for (final m in motions) DropdownMenuItem(value: m, child: Text(motionLabels[m]!))],
          onChanged: (v) => v == null ? null : onMotion(v),
        ),
        Align(alignment: Alignment.centerLeft, child: Padding(padding: const EdgeInsets.only(top: 6), child: Text('Change anything here and only this scene is re-voiced.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)))),
    ];
  }
}

class _SaveBar extends StatelessWidget {
  const _SaveBar({required this.saving, required this.words, this.target, required this.onSave, required this.onDiscard});
  final bool saving;
  final int words;
  final List<num>? target;
  final Future<bool> Function({String reason}) onSave;
  final VoidCallback onDiscard;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final secs = (words / 2.7).round();
    final targetText = target != null && target!.length == 2 ? ' / target ${target![0]}–${target![1]}s' : '';
    return Material(
      elevation: 8,
      color: cs.surfaceContainerHigh,
      child: SafeArea(top: false, child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Row(children: [
          const Icon(Icons.edit, size: 18),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              'Unsaved edits · $words words (~${secs}s$targetText)',
              style: const TextStyle(fontWeight: FontWeight.w600),
              overflow: TextOverflow.ellipsis,
            ),
          ),
          TextButton(onPressed: saving ? null : onDiscard, child: const Text('Discard')),
          const SizedBox(width: 6),
          FilledButton(onPressed: saving ? null : () => onSave(), child: saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Save')),
        ]),
      )),
    );
  }
}

class _LocksSection extends StatelessWidget {
  const _LocksSection({required this.ids, required this.c, required this.needed, required this.onAdd, required this.onRemove});
  final List<String> ids;
  final Map<String, TextEditingController> c;
  final bool needed;
  final VoidCallback onAdd;
  final void Function(String) onRemove;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Section(
      title: 'Keep the look consistent',
      help: 'Describe each recurring character, creature or place once. The exact words are pasted into every picture that shows it, so it never changes between scenes.',
      trailing: ids.isEmpty && needed ? const Pill('recommended', color: Palette.warn) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final id in ids) ...[
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(border: Border.all(color: t.colorScheme.outlineVariant), borderRadius: BorderRadius.circular(14)),
            child: Column(children: [
              Row(children: [
                Expanded(child: TextField(controller: c['lock.$id.label'], decoration: const InputDecoration(labelText: 'Name'))),
                IconButton(tooltip: 'Remove', onPressed: () => onRemove(id), icon: const Icon(Icons.delete_outline)),
              ]),
              const SizedBox(height: 10),
              TextField(controller: c['lock.$id.phrase'], maxLines: null, decoration: const InputDecoration(labelText: 'Exact look', hintText: 'a tall traveler in a patched indigo cloak, small glowing paper lantern')),
            ]),
          ),
          const SizedBox(height: 10),
        ],
        OutlinedButton.icon(onPressed: onAdd, icon: const Icon(Icons.add), label: const Text('Add character / place')),
        if (ids.isEmpty && needed) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Tip: ask “Edit with AI” to “keep every recurring character looking the same”.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
      ]),
    );
  }
}

class _CastSection extends StatelessWidget {
  const _CastSection({
    required this.castIds, required this.c, required this.roles, required this.kokoro,
    required this.voices, required this.auditioningId,
    required this.onAdd, required this.onRemove, required this.onHear, required this.onRole, required this.onKokoro,
  });
  final List<String> castIds;
  final Map<String, TextEditingController> c;
  final Map<String, String> roles;
  final Map<String, String> kokoro;
  final List<String> voices;
  final String? auditioningId;
  final VoidCallback onAdd;
  final void Function(String) onRemove;
  final void Function(String) onHear;
  final void Function(String, String) onRole;
  final void Function(String, String) onKokoro;

  @override
  Widget build(BuildContext context) {
    return Section(
      title: 'Characters & voices',
      help: 'Give each speaker their own voice and color tag scenes by who speaks each line (e.g. Max vs Greg).',
      trailing: castIds.isEmpty ? null : Pill('${castIds.length} speaker${castIds.length == 1 ? '' : 's'}', color: Palette.seafoam),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (var i = 0; i < castIds.length; i++) ...[
          () {
            final id = castIds[i];
            final col = _speakerPalette[i % _speakerPalette.length];
            final curK = kokoro[id] ?? '';
            final vList = curK.isNotEmpty && !voices.contains(curK) ? [curK, ...voices] : voices;
            return Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: col.withValues(alpha: .06),
                border: Border.all(color: col.withValues(alpha: .45)),
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(children: [
                Row(children: [
                  Container(width: 12, height: 12, decoration: BoxDecoration(color: col, shape: BoxShape.circle)),
                  const SizedBox(width: 8),
                  Expanded(child: TextField(controller: c['cast.$id.name'], decoration: InputDecoration(labelText: 'Speaker name ($id)'))),
                  const SizedBox(width: 8),
                  IconButton(
                    tooltip: 'Hear voice sample',
                    onPressed: auditioningId == id ? null : () => onHear(id),
                    icon: auditioningId == id ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.volume_up_outlined),
                  ),
                  IconButton(tooltip: 'Remove speaker', onPressed: () => onRemove(id), icon: const Icon(Icons.delete_outline)),
                ]),
                const SizedBox(height: 10),
                TextField(
                  controller: c['cast.$id.persona'],
                  decoration: const InputDecoration(
                    labelText: 'Character / personality',
                    hintText: 'e.g. skeptical, fast-talking tech fan or dry, calm engineer',
                  ),
                ),
                const SizedBox(height: 10),
                Row(children: [
                  Expanded(
                    flex: 2,
                    child: DropdownButtonFormField<String>(
                      initialValue: const ['male', 'female', 'narrator'].contains(roles[id]) ? roles[id] : 'male',
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Role'),
                      items: const [
                        DropdownMenuItem(value: 'male', child: Text('Male')),
                        DropdownMenuItem(value: 'female', child: Text('Female')),
                        DropdownMenuItem(value: 'narrator', child: Text('Narrator')),
                      ],
                      onChanged: (v) { if (v != null) onRole(id, v); },
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 3,
                    child: DropdownButtonFormField<String>(
                      initialValue: curK,
                      isExpanded: true,
                      decoration: const InputDecoration(labelText: 'Kokoro voice'),
                      items: [
                        const DropdownMenuItem(value: '', child: Text('Use role default', overflow: TextOverflow.ellipsis)),
                        for (final v in vList) DropdownMenuItem(value: v, child: Text(kokoroLabel(v), overflow: TextOverflow.ellipsis)),
                      ],
                      onChanged: (v) { if (v != null) onKokoro(id, v); },
                    ),
                  ),
                ]),
              ]),
            );
          }(),
        ],
        OutlinedButton.icon(onPressed: onAdd, icon: const Icon(Icons.record_voice_over), label: const Text('Add speaker')),
      ]),
    );
  }
}
