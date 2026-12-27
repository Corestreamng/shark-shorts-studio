import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/conversation_options.dart';
import 'project_screen.dart';
import 'sheets.dart';
import 'steps/video_step.dart';
import 'style_picker.dart';

/// Step 0 of making a short: a page (not a modal) with room for the title, the format,
/// the style picker and a live preview of each style's short sample clip.
/// When [editSlug] is provided, it edits the existing project's brief in place instead of creating a new one.
class CreateShortPage extends StatefulWidget {
  const CreateShortPage({super.key, this.initialStyle, this.initialFormat, this.editSlug, this.initialBrief, this.initialTopic});
  final String? initialTopic;
  final String? initialStyle;
  final String? initialFormat;
  final String? editSlug;
  final Json? initialBrief;
  @override
  State<CreateShortPage> createState() => _CreateShortPageState();
}

class _CreateShortPageState extends State<CreateShortPage> {
  bool get _isEditing => widget.editSlug != null;
  Json? catalog;
  String? loadError;
  late String format = widget.initialBrief?['format'] as String? ?? widget.initialFormat ?? 'explainer';
  late String? style = widget.initialBrief?['style'] as String? ?? widget.initialStyle;
  late String? dramaStyle = widget.initialBrief?['dramaStyle'] as String?;
  bool moreOptions = false;
  late int durationSeconds = (widget.initialBrief?['durationSeconds'] as num?)?.round() ?? 60;
  late String? narrativeMode = widget.initialBrief?['narrativeMode'] as String?;
  late String visualEngine = (widget.initialBrief?['visualEngine'] as String?) ?? 'auto';
  late bool skipAutoReview = widget.initialBrief?['skipAutoReview'] == true;
  final customSec = TextEditingController();
  final topic = TextEditingController();
  final notes = TextEditingController();
  final assetsDir = TextEditingController();
  late Json conversation = widget.initialBrief?['conversation'] is Map
      ? Map<String, dynamic>.from(widget.initialBrief!['conversation'] as Map)
      : {'addressByName': true, 'characterDepth': true};
  List<String> kokoroVoices = const [];
  bool busy = false;
  /// Hosted service, Simple view: stop after the script so it can be read before the video is made.
  bool readFirst = true;
  String? preferredStyle;
  bool lengthChosen = false;
  int maxSeconds = 300;

  static const _lengthPresets = [
    (30, '30s'),
    (45, '45s'),
    (60, '1 min'),
    (90, '90s'),
    (120, '2 min'),
  ];

  /// Which kind of video an idea reads like. A starting guess the person can change.
  static String guessFormat(String idea) {
    final s = idea.toLowerCase();
    bool has(String pattern) => RegExp(pattern).hasMatch(s);
    if (has(r'^how (to|do i|can i)\b|\b(tips|ways to|step by step)\b')) return 'howto';
    if (has(r'\b(myth|legend|goddess|god of|spirit|dragon)\b')) return 'mythic';
    if (has(r'\b(betray\w*|heiress|revenge|billionaire|divorce|affair)\b')) return 'drama';
    if (has(r'\b(story|tale|who never|once upon|learned to)\b')) return 'animated-story';
    if (has(r'\b(why did|how did|history|ancient|before \w+ (were|was)|invented|century)\b')) return 'stickman-doc';
    return 'explainer';
  }

  /// Off once the person chooses a kind or a look themselves, and for anything that already has one.
  late bool autoFormat = widget.editSlug == null && widget.initialStyle == null && widget.initialFormat == null;

  void _guess() {
    if (!autoFormat || catalog == null || (Scope.maybeOf(context)?.proMode ?? false)) return;
    final f = guessFormat(topic.text);
    if (f != format && formats.any((x) => x['id'] == f)) setState(() { style = null; _pickFormat(f); });
  }

  static const ideas = {
    'explainer': ['how noise-cancelling headphones work', 'the new iPhone Action Button, explained', 'what this paper found about sleep'],
    'howto': ['how to peel garlic in 10 seconds', 'why your phone battery dies fast', 'fold a fitted sheet properly'],
    'stickman-doc': ['why did humans adopt dogs', 'how did people tell time before clocks', 'why do we cook food'],
    'animated-story': ['the lighthouse keeper who never slept', 'a robot that learned to laugh', 'the last day of summer'],
    'mythic': ['the ferryman of the silent river', 'the lantern that burned without oil', 'the mountain that listened'],
    'drama': ['the deed in the drawer', 'the waitress was the heiress', 'a fox spirit rents the flat upstairs'],
  };

  @override
  void initState() {
    super.initState();
    final b = widget.initialBrief;
    if (widget.initialTopic != null) topic.text = widget.initialTopic!;
    if (b != null) {
      topic.text = '${b['topic'] ?? ''}';
      notes.text = '${b['notes'] ?? ''}';
      assetsDir.text = '${b['assetsDir'] ?? ''}';
      final sec = (b['durationSeconds'] as num?)?.round();
      if (sec != null && !_lengthPresets.any((p) => p.$1 == sec)) {
        customSec.text = '$sec';
      }
    }
    topic.addListener(_guess);
    _load();
  }

  @override
  void dispose() {
    customSec.dispose();
    topic.dispose();
    notes.dispose();
    assetsDir.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final api = Scope.read(context).api!;
      final c = await api.catalog();
      List<String> voices = const [];
      Json start = const {};
      try {
        final st = await api.settings();
        start = Map<String, dynamic>.from(((st['config'] as Json?)?['newVideo'] as Map?) ?? const {});
        voices = (((st['kokoro'] as Json?)?['voices'] as List?) ?? const []).cast<String>();
      } on ApiException { /* ignore if settings unavailable */ }
      if (!mounted) return;
      setState(() {
        catalog = c;
        kokoroVoices = voices;
        if (!_isEditing && Scope.read(context).isSaas) {
          maxSeconds = ((Scope.read(context).account?['plan'] as Json?)?['maxSeconds'] as num?)?.toInt() ?? 300;
          preferredStyle = widget.initialStyle == null ? start['style'] as String? : null;
          if (preferredStyle != null) style = null;
          final saved = (start['durationSeconds'] as num?)?.round() ?? durationSeconds;
          if (!lengthChosen) durationSeconds = saved > maxSeconds ? (maxSeconds < 90 ? maxSeconds - 10 : maxSeconds) : saved;
          if (!_lengthPresets.any((p) => p.$1 == durationSeconds)) customSec.text = '$durationSeconds';
        }
        if (widget.initialStyle != null && !_isEditing) {
          final stObj = ((c['artStyles'] as List?) ?? []).cast<Json>().where((x) => x['id'] == widget.initialStyle).firstOrNull;
          final fmts = ((stObj?['formats'] as List?) ?? const []).cast<String>();
          if (fmts.isNotEmpty && !fmts.contains(format)) format = fmts.first;
        }
        _pickFormat(format);
        if (widget.initialStyle != null) {
          final ok = artStylesFor(catalog, format).map((s) => s['id']).toSet();
          if (ok.contains(widget.initialStyle)) style = widget.initialStyle;
        }
      });
      _guess();
    } on ApiException catch (e) {
      if (mounted) setState(() => loadError = e.message);
    }
  }

  List<Json> get formats => ((catalog?['formats'] as List?) ?? []).cast<Json>();
  Json? get fmt => formats.where((f) => f['id'] == format).firstOrNull;
  bool get needsDrama => const ['drama', 'mythic', 'animated-story'].contains(format);

  void _pickFormat(String f) {
    final prevStyle = style;
    format = f;
    final def = formats.where((x) => x['id'] == f).firstOrNull?['defaultStyle'] as String?;
    final ok = artStylesFor(catalog, f).map((s) => s['id']).toSet();
    if (autoFormat && preferredStyle != null && ok.contains(preferredStyle)) {
      style = preferredStyle;
    } else if (style == null || !ok.contains(style)) {
      style = def ?? (ok.isNotEmpty ? ok.first as String : null);
      if (prevStyle != null && style != prevStyle && mounted) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (mounted) toast(context, 'Style switched to match the new format.');
        });
      }
    }
    if (!needsDrama) dramaStyle = null;
    if (f == 'drama' && dramaStyle == null) dramaStyle = 'revenge-reversal';
  }

  Future<void> _submit() async {
    final s = Scope.read(context);
    if (topic.text.trim().isEmpty) return toast(context, 'Give your video a title or topic first.', error: true);
    setState(() => busy = true);
    try {
      if (_isEditing) {
        final prev = widget.initialBrief ?? const {};
        final nextTopic = topic.text.trim();
        final nextNotes = notes.text.trim();
        final prevTopic = '${prev['topic'] ?? ''}'.trim();
        final prevNotes = '${prev['notes'] ?? ''}'.trim();
        final prevFormat = '${prev['format'] ?? format}';
        final prevDuration = (prev['durationSeconds'] as num?)?.round() ?? 60;
        final prevStyle = prev['style'] as String?;
        final prevDrama = prev['dramaStyle'] as String?;
        final prevMode = prev['narrativeMode'] as String?;
        final prevEngine = (prev['visualEngine'] as String?) ?? 'auto';

        final prevConv = prev['conversation'] ?? const {'addressByName': true, 'characterDepth': true};
        final storyChanged = nextTopic != prevTopic ||
            nextNotes != prevNotes ||
            format != prevFormat ||
            durationSeconds != prevDuration ||
            narrativeMode != prevMode ||
            jsonEncode(conversation) != jsonEncode(prevConv);
        final styleChanged = style != prevStyle || dramaStyle != prevDrama || visualEngine != prevEngine;

        await s.api!.updateBrief(
          widget.editSlug!,
          topic: nextTopic,
          notes: nextNotes.isEmpty ? null : nextNotes,
          format: format,
          style: style,
          dramaStyle: dramaStyle ?? '', // empty clears it
          durationSeconds: durationSeconds == prevDuration ? null : durationSeconds, // null leaves it alone
          narrativeMode: narrativeMode,
          visualEngine: visualEngine,
          skipAutoReview: skipAutoReview,
          assetsDir: assetsDir.text.trim().isEmpty ? null : assetsDir.text.trim(),
          conversation: conversation,
        );
        await s.reload();
        await s.refreshProjects();
        if (!mounted) return;
        final hasScript = s.project?['hasScript'] == true;
        if (storyChanged && hasScript) {
          final rewrite = await showDialog<bool>(
            context: context,
            builder: (d) => AlertDialog(
              title: const Text('Brief updated'),
              content: Text(
                'You changed details that shape the script (topic, notes, format, or length). '
                'Would you like to rewrite the script now to match? Your current script stays in History.'
                '${styleChanged ? '\n\nYour new style will also update pictures and video on the next build.' : ''}',
              ),
              actions: [
                TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Keep current script')),
                FilledButton.icon(
                  onPressed: () => Navigator.pop(d, true),
                  icon: const Icon(Icons.auto_awesome, size: 18),
                  label: const Text('Rewrite script now'),
                ),
              ],
            ),
          );
          if (!mounted) return;
          if (rewrite == true) {
            await runStage(context, 'script');
          } else {
            toast(context, styleChanged ? 'Brief updated — style changes will rebuild next' : 'Brief updated');
          }
          if (!mounted) return;
          Navigator.of(context).pop(true);
          return;
        }
        toast(
          context,
          styleChanged
              ? 'Brief updated — pictures and video marked to update'
              : 'Brief updated',
        );
        Navigator.of(context).pop(true);
        return;
      }
      final p = await s.api!.createProject(
        format, topic.text.trim(),
        notes.text.trim().isEmpty ? null : notes.text.trim(),
        style: style, dramaStyle: dramaStyle,
        durationSeconds: durationSeconds,
        narrativeMode: narrativeMode,
        visualEngine: visualEngine == 'auto' ? null : visualEngine,
        skipAutoReview: skipAutoReview ? true : null,
        assetsDir: assetsDir.text.trim().isEmpty ? null : assetsDir.text.trim(),
        conversation: conversation,
      );
      await s.refreshProjects();
      await s.open(p['slug'] as String);
      if (!mounted) return;
      if (s.isSaas && !s.proMode) await runStage(context, readFirst ? 'script' : 'build');
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const ProjectScreen()));
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        setState(() => busy = false);
      }
    }
  }

  Widget _formatSection(BuildContext context) {
    final t = Theme.of(context);
    return Section(
                title: 'Format',
                help: 'The kind of story shapes how it is written, paced and drawn.',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  LayoutBuilder(builder: (c, box) {
                    final cols = box.maxWidth > 620 ? 2 : 1;
                    final w = (box.maxWidth - (cols - 1) * 10) / cols;
                    return Wrap(spacing: 10, runSpacing: 10, children: [
                      for (final f in formats)
                        SizedBox(width: w, child: _FormatTile(f: f, selected: format == f['id'], onTap: () => setState(() { autoFormat = false; _pickFormat(f['id'] as String); }))),
                    ]);
                  }),
                  if (needsDrama) ...[
                    const SizedBox(height: 18),
                    Row(children: [
                      Text('What kind of story?', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                      if (format != 'drama') ...[const SizedBox(width: 8), const Pill('optional')],
                    ]),
                    const SizedBox(height: 8),
                    DramaStylePicker(catalog: catalog!, selected: dramaStyle, allowNone: format != 'drama', onPick: (id) => setState(() => dramaStyle = id)),
                  ],
                ]),
              );
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    if (catalog == null) {
      return Scaffold(
        appBar: AppBar(title: StudioBrandTitle(subtitle: _isEditing ? 'Step 0 · Edit brief' : 'Step 0 · Create a short')),
        body: Center(
          child: loadError != null
              ? Padding(padding: const EdgeInsets.all(32), child: Text(loadError!, textAlign: TextAlign.center))
              : const CircularProgressIndicator(),
        ),
      );
    }
    final styles = artStylesFor(catalog, format);
    final sel = styles.where((s) => s['id'] == style).firstOrNull;
    final proMode = Scope.of(context).proMode;
    final allOptions = proMode || _isEditing || moreOptions;
    final summary = [if (sel != null) '${sel['label']}', '${fmt?['label'] ?? format}', '${durationSeconds}s'].join(' · ');
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: StudioBrandTitle(subtitle: _isEditing ? 'Step 0 · Edit brief' : 'Step 0 · Create a short'),
      ),
      bottomNavigationBar: _CreateBar(
        busy: busy, isEditing: _isEditing, summary: summary, onPressed: _submit,
        readFirst: !_isEditing && !proMode && Scope.of(context).isSaas ? readFirst : null,
        onReadFirst: (v) => setState(() => readFirst = v),
      ),
      body: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, 12, 16, 28 + MediaQuery.of(context).viewInsets.bottom),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 980),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _StageHeader(isEditing: _isEditing),
              const SizedBox(height: 16),
              Section(
                title: 'Title & idea',
                help: 'What should this short be about? Give it a working title or a topic — the writer turns it into a script you can change line by line.',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  TextField(
                    controller: topic,
                    minLines: 1,
                    maxLines: 2,
                    style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w600),
                    decoration: InputDecoration(
                      labelText: 'Title or topic',
                      hintText: format == 'drama' ? 'The premise in one line' : 'Any topic you want explained or told',
                      prefixIcon: const Icon(Icons.title),
                    ),
                    textInputAction: TextInputAction.next,
                  ),
                  const SizedBox(height: 10),
                  Text('Not sure? Tap an idea:', style: t.textTheme.labelMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 4, children: [
                    for (final i in ideas[format] ?? const <String>[]) ActionChip(label: Text(i, style: const TextStyle(fontSize: 12)), onPressed: () => setState(() => topic.text = i)),
                  ]),
                  const SizedBox(height: 16),
                  Text('Target video length: ${durationSeconds}s (~${(durationSeconds / 5.5).round()} scenes)', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    for (final (sec, lbl) in _lengthPresets.where((p) => p.$1 <= maxSeconds))
                      ChoiceChip(
                        label: Text(lbl),
                        selected: durationSeconds == sec && customSec.text.isEmpty,
                        onSelected: (_) => setState(() { lengthChosen = true; durationSeconds = sec; customSec.clear(); }),
                      ),
                    if (allOptions)
                      SizedBox(
                        width: 112,
                        child: TextField(
                          controller: customSec,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(isDense: true, hintText: 'Custom (s)', contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 8)),
                          onChanged: (v) {
                            final parsed = int.tryParse(v.trim());
                            if (parsed != null && parsed >= 10 && parsed <= maxSeconds) setState(() { lengthChosen = true; durationSeconds = parsed; });
                          },
                        ),
                      ),
                  ]),
                ]),
              ),
              if (!proMode && !_isEditing) ...[
                const SizedBox(height: 8),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: () => setState(() => moreOptions = !moreOptions),
                    icon: Icon(moreOptions ? Icons.expand_less : Icons.expand_more),
                    label: Text(moreOptions ? 'Fewer options' : 'More options: notes, characters, your own pictures'),
                  ),
                ),
              ],
              if (allOptions) ...[
                const SizedBox(height: 16),
                Section(
                  title: 'Writing & quality controls',
                  trailing: const Pill('Pro'),
                  help: 'Fine-tune how scenes are planned, how this style draws them, and whether automatic checks run on Standard and final videos.',
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Narrative approach', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 6),
                    Wrap(spacing: 8, runSpacing: 6, children: [
                      for (final opt in const [
                        (null, 'Auto (from topic)', 'Detects teaching, history, or fiction automatically'),
                        ('teaching', 'Teaching & how-to', 'Baby steps, worked steps, and scope notes'),
                        ('documentary', 'History & documentary', 'Dates, places, real actors, and era details'),
                        ('story', 'Story & fiction', 'Characters, setting, action, and payoff'),
                      ])
                        Tooltip(
                          message: opt.$3,
                          child: ChoiceChip(
                            label: Text(opt.$2),
                            selected: narrativeMode == opt.$1,
                            onSelected: (_) => setState(() => narrativeMode = opt.$1),
                          ),
                        ),
                    ]),
                    const SizedBox(height: 14),
                    Text('Visual approach', style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 4),
                    Text(
                      sel?['explainerExample'] != null
                          ? 'Auto follows this style\'s continuous film approach. Switch to Per-scene visuals to draw every shot separately in the same locked style.'
                          : sel?['graphics'] == 'code'
                              ? 'This style draws every shot separately in code, locked to one shared palette, fonts, and mood.'
                              : 'This style uses grounded still pictures locked to one shared look.',
                      style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
                    ),
                    const SizedBox(height: 6),
                    Wrap(spacing: 8, runSpacing: 6, children: [
                      ChoiceChip(
                        label: const Text('Auto (style default)'),
                        selected: visualEngine == 'auto',
                        onSelected: (_) => setState(() => visualEngine = 'auto'),
                      ),
                      if (sel?['explainerExample'] != null)
                        ChoiceChip(
                          label: const Text('Continuous film'),
                          selected: visualEngine == 'film',
                          onSelected: (_) => setState(() => visualEngine = 'film'),
                        ),
                      if (sel?['graphics'] == 'code')
                        ChoiceChip(
                          label: const Text('Per-scene visuals'),
                          selected: visualEngine == 'scenes',
                          onSelected: (_) => setState(() => visualEngine = 'scenes'),
                        ),
                    ]),
                    const SizedBox(height: 10),
                    SwitchListTile.adaptive(
                      contentPadding: EdgeInsets.zero,
                      title: const Text('Skip automatic quality checks'),
                      subtitle: const Text('Standard and final videos normally review the script and sample frames automatically. Drafts already skip checks to stay fast.'),
                      value: skipAutoReview,
                      onChanged: (v) => setState(() => skipAutoReview = v),
                    ),
                  ]),
                ),
              ],
              if (allOptions) ...[
                const SizedBox(height: 16),
                Section(
                  title: 'Script & voices',
                  trailing: const Pill('optional'),
                  help: 'Extra direction for the writer, characters and voices, or your own pictures and clips.',
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    TextField(controller: notes, maxLines: 2, decoration: InputDecoration(labelText: 'Notes for the writer (optional)', hintText: fmt?['factual'] == true ? 'audience, device/platform, sources to use, things to avoid' : 'tone, characters, things to avoid')),
                    const SizedBox(height: 12),
                    ConversationOptionsCard(
                      value: conversation,
                      artStyle: sel,
                      kokoroVoices: kokoroVoices,
                      initiallyExpanded: false,
                      onChanged: (v) => setState(() => conversation = v),
                    ),
                    const SizedBox(height: 12),
                    if (!Scope.of(context).isSaas) Row(children: [
                      Expanded(child: TextField(controller: assetsDir, decoration: const InputDecoration(labelText: 'Pictures & clips folder (optional)', hintText: 'Folder of screenshots, GIFs, video clips or .md guides'))),
                      if (!kIsWeb) ...[
                        const SizedBox(width: 8),
                        IconButton(
                          tooltip: 'Browse folder…',
                          icon: const Icon(Icons.folder_open),
                          onPressed: () async {
                            final picked = await FilePicker.pickDirectory();
                            if (picked != null && picked.scheme != 'content') {
                              setState(() => assetsDir.text = picked.scheme == 'file' ? picked.toFilePath() : picked.toString());
                            }
                          },
                        ),
                      ],
                    ]),
                    if (fmt?['factual'] == true) Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Row(children: [const Icon(Icons.verified_outlined, size: 16, color: Palette.ok), const SizedBox(width: 6), Expanded(child: Text('Facts are researched and checked against sources before anything is written.', style: t.textTheme.bodySmall))]),
                    ),
                  ]),
                ),
              ],
              const SizedBox(height: 16),
              if (proMode || _isEditing) _formatSection(context)
              else Card(
                margin: EdgeInsets.zero,
                clipBehavior: Clip.antiAlias,
                child: ExpansionTile(
                  leading: const Icon(Icons.auto_awesome, color: Palette.seafoam),
                  title: Text('Kind of video: ${fmt?['label'] ?? format}'),
                  subtitle: Text(autoFormat ? 'Chosen from your idea. Tap to change it.' : 'Tap to change it.'),
                  shape: const Border(),
                  childrenPadding: const EdgeInsets.all(8),
                  children: [_formatSection(context)],
                ),
              ),
              const SizedBox(height: 16),
              Section(
                title: 'Style & preview',
                help: 'Pick the look for your short. Watch a 5-second sample clip to see how each style moves before you choose.',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (sel != null) ...[
                    _StylePreviewCard(style: sel),
                    const SizedBox(height: 16),
                  ],
                  _LookShortlist(
                    catalog: catalog!,
                    format: format,
                    selected: style,
                    recommended: fmt?['defaultStyle'] as String?,
                    onPick: (id) => setState(() { autoFormat = false; style = id; }),
                    onCatalogRefresh: _load,
                  ),
                ]),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Step 0 headline and the six-stage flow so the person sees where creating/editing sits.
class _StageHeader extends StatelessWidget {
  const _StageHeader({required this.isEditing});
  final bool isEditing;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(18),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Icon(isEditing ? Icons.tune : Icons.add_circle_outline, color: Palette.seafoam),
            const SizedBox(width: 8),
            Text(isEditing ? 'Step 0 · Project brief' : 'Step 0 · Create a short', style: t.textTheme.labelLarge?.copyWith(color: Palette.seafoam, fontWeight: FontWeight.w800)),
          ]),
          const SizedBox(height: 6),
          Text(isEditing ? 'Update your short\'s brief' : 'Start with a title and a style', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(
            isEditing
                ? 'Changes here update this project directly — no duplicate project is created, and your existing script is kept until you rewrite it.'
                : 'Say what it is about and pick a look. You can change everything afterwards.',
            style: t.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
          ),
        ]),
      ),
    );
  }
}

/// A handful of looks to choose from; the whole gallery is one tap away.
class _LookShortlist extends StatelessWidget {
  const _LookShortlist({required this.catalog, required this.format, required this.selected, required this.recommended, required this.onPick, required this.onCatalogRefresh});
  final Json catalog;
  final String format;
  final String? selected, recommended;
  final ValueChanged<String> onPick;
  final VoidCallback onCatalogRefresh;
  static const _count = 6;

  Future<void> _browse(BuildContext context) async {
    final picked = await Navigator.of(context).push(MaterialPageRoute<String>(
      builder: (c) => Scaffold(
        appBar: AppBar(title: const Text('All looks')),
        body: SingleChildScrollView(
          padding: const EdgeInsets.all(16),
          child: ArtStylePicker(catalog: catalog, format: format, selected: selected, recommended: recommended, onCatalogRefresh: onCatalogRefresh, onPick: (id) => Navigator.pop(c, id)),
        ),
      ),
    ));
    if (picked != null) onPick(picked);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final all = artStylesFor(catalog, format);
    if (all.isEmpty) return Text('This format uses its own look.', style: t.textTheme.bodySmall);
    final byId = {for (final s in all) '${s['id']}': s};
    // What is chosen and what suits the format first, then looks that have a sample to watch.
    final ids = <String>{
      for (final id in [selected, recommended]) if (id != null && byId.containsKey(id)) id,
      // Rendered samples show what a look really does; they beat plain title cards.
      for (final s in all) if (s['hasPreview'] == true && s['explainerExample'] != null) '${s['id']}',
      for (final s in all) if (s['hasPreview'] == true) '${s['id']}',
      ...byId.keys,
    }.take(_count).toList();
    final api = Scope.maybeOf(context)?.api;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      LayoutBuilder(builder: (context, box) {
        final cols = box.maxWidth > 620 ? 6 : 3;
        final w = (box.maxWidth - (cols - 1) * 8) / cols;
        return Wrap(spacing: 8, runSpacing: 8, children: [
          for (final id in ids)
            SizedBox(
              width: w,
              child: InkWell(
                onTap: () => onPick(id),
                borderRadius: BorderRadius.circular(12),
                child: Column(children: [
                  Container(
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: id == selected ? Palette.seafoam : t.colorScheme.outlineVariant, width: id == selected ? 2 : 1)),
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(11),
                      child: AspectRatio(
                        aspectRatio: 9 / 14,
                        child: api != null && byId[id]!['hasPoster'] == true
                            ? Image.network(api.stylePosterUrl(id), fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.palette_outlined))
                            : Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.palette_outlined)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text('${byId[id]!['label']}', maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: t.textTheme.labelSmall),
                ]),
              ),
            ),
        ]);
      }),
      if (all.length > _count) ...[
        const SizedBox(height: 10),
        OutlinedButton.icon(onPressed: () => _browse(context), icon: const Icon(Icons.grid_view), label: Text('Browse all ${all.length} looks')),
      ],
    ]);
  }
}

/// Prominent preview of the chosen style: poster, name, blurb and its looping short sample clip.
class _StylePreviewCard extends StatelessWidget {
  const _StylePreviewCard({required this.style});
  final Json style;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    final api = Scope.maybeOf(context)?.api;
    final id = '${style['id']}';
    final th = (style['theme'] as Json?) ?? const {};
    Color parseHex(String? h, Color fallback) {
      if (h == null || h.isEmpty) return fallback;
      final clean = h.replaceAll('#', '');
      final v = int.tryParse('ff$clean', radix: 16);
      return v == null ? fallback : Color(v);
    }
    final sw = ((style['swatch'] as List?) ?? const []).cast<String>();
    final ground = parseHex('${th['ground'] ?? ''}', cs.surfaceContainerHighest);
    final ink = parseHex('${th['ink'] ?? ''}', cs.onSurface);
    final accent = parseHex('${th['accent'] ?? ''}', Palette.seafoam);
    final swatchFallback = Container(
      color: ground,
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          for (final c in sw.take(4))
            Container(
              width: 14, height: 14,
              margin: const EdgeInsets.only(right: 4),
              decoration: BoxDecoration(color: parseHex(c, accent), shape: BoxShape.circle, border: Border.all(color: ink.withValues(alpha: .3))),
            ),
        ]),
        const Spacer(),
        Text('Aa', style: TextStyle(color: ink, fontSize: 30, fontWeight: FontWeight.w900, height: 1)),
        const SizedBox(height: 6),
        Container(height: 6, width: 56, decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(3))),
      ]),
    );
    final clipAsset = style['hasPreview'] == true ? sampleStyleClip(style) : null;
    final clipUrl = api != null && style['hasPreview'] == true ? api.stylePreviewUrl(id) : null;
    final hasClip = clipAsset != null || clipUrl != null;
    final poster = api != null && style['hasPoster'] == true
        ? Image.network(
            api.stylePosterUrl(id),
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => swatchFallback),
          )
        : Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => swatchFallback);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: cs.surfaceContainerHighest.withValues(alpha: .45),
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: cs.outlineVariant),
      ),
      child: LayoutBuilder(builder: (context, box) {
        final wide = box.maxWidth > 520;
        final preview = SizedBox(
          width: wide ? 168 : 124,
          child: AspectRatio(
            aspectRatio: 9 / 16,
            child: hasClip
                ? ClipPlayer(
                    key: ValueKey('create-preview-$id'),
                    asset: clipAsset,
                    url: clipUrl,
                    autoPlay: true,
                    muted: true,
                    fit: BoxFit.cover,
                    showControls: false,
                  )
                : ClipRRect(borderRadius: BorderRadius.circular(12), child: poster),
          ),
        );
        final info = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            const Icon(Icons.movie_filter_outlined, size: 18, color: Palette.seafoam),
            const SizedBox(width: 6),
            Expanded(child: Text('${style['label']}', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
            const Pill('Selected', color: Palette.ok, icon: Icons.check),
          ]),
          const SizedBox(height: 6),
          if ('${style['blurb'] ?? ''}'.isNotEmpty) Text('${style['blurb']}', style: t.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant)),
          const SizedBox(height: 10),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(hasClip ? Icons.play_circle_outline : Icons.image_outlined, size: 18, color: hasClip ? Palette.seafoam : cs.onSurfaceVariant),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                hasClip ? '5-second sample looping — press play on any tile below to preview another style.' : 'This look has no sample clip yet. Tap below to see more styles.',
                style: t.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant),
              ),
            ),
          ]),
        ]);
        if (!wide) return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [preview, const SizedBox(height: 12), info]);
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [preview, const SizedBox(width: 16), Expanded(child: info)]);
      }),
    );
  }
}

/// Sticky bottom bar with the Create / Save action so it stays in reach while choosing a style.
class _CreateBar extends StatelessWidget {
  const _CreateBar({required this.busy, required this.isEditing, required this.summary, required this.onPressed, this.readFirst, required this.onReadFirst});
  /// Null where there is no such choice; otherwise the one button makes the whole video.
  final bool? readFirst;
  final ValueChanged<bool> onReadFirst;
  final bool busy;
  final bool isEditing;
  final String summary;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Material(
      color: t.colorScheme.surface,
      elevation: 3,
      child: SafeArea(
        top: false,
        child: Align(
          alignment: Alignment.center,
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 980),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                if (readFirst != null) SwitchListTile(dense: true, contentPadding: EdgeInsets.zero, title: const Text('Let me read the script first'), value: readFirst!, onChanged: busy ? null : onReadFirst),
                Row(children: [
                Expanded(child: Text(summary, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
                const SizedBox(width: 12),
                if (isEditing) ...[
                  TextButton(onPressed: busy ? null : () => Navigator.of(context).pop(false), child: const Text('Cancel')),
                  const SizedBox(width: 6),
                ],
                FilledButton.icon(
                  onPressed: busy ? null : onPressed,
                  icon: busy
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : Icon(isEditing ? Icons.check : Icons.arrow_forward, size: 18),
                  label: Text(busy ? (isEditing ? 'Saving…' : 'Creating…') : (isEditing ? 'Save brief' : readFirst != null ? 'Make my video' : 'Create short')),
                ),
                ]),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _FormatTile extends StatelessWidget {
  const _FormatTile({required this.f, required this.selected, required this.onTap});
  final Json f;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final id = f['id'] as String;
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? cs.primaryContainer.withValues(alpha: .6) : null,
          border: Border.all(color: selected ? cs.primary : cs.outlineVariant, width: selected ? 2 : 1),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(formatIcon(id), color: selected ? cs.primary : cs.onSurfaceVariant),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text('${f['label']}', style: const TextStyle(fontWeight: FontWeight.w700)),
              if (f['factual'] == true) const Pill('fact-checked', color: Palette.ok),
              if (f['requiresAIDisclosure'] == true) const Pill('AI label', color: Palette.warn),
            ]),
            const SizedBox(height: 2),
            Text('${f['blurb'] ?? ''}', style: Theme.of(context).textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
          ])),
          if (selected) Icon(Icons.check_circle, color: cs.primary),
        ]),
      ),
    );
  }
}
