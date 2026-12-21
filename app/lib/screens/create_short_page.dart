import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/conversation_options.dart';
import 'project_screen.dart';
import 'steps/video_step.dart';
import 'style_picker.dart';

/// Step 0 of making a short: a page (not a modal) with room for the title, the format,
/// the style picker and a live preview of each style's short sample clip.
class CreateShortPage extends StatefulWidget {
  const CreateShortPage({super.key, this.initialStyle, this.initialFormat});
  final String? initialStyle;
  final String? initialFormat;
  @override
  State<CreateShortPage> createState() => _CreateShortPageState();
}

class _CreateShortPageState extends State<CreateShortPage> {
  Json? catalog;
  String? loadError;
  late String format = widget.initialFormat ?? 'explainer';
  late String? style = widget.initialStyle;
  String? dramaStyle;
  int durationSeconds = 60;
  final customSec = TextEditingController();
  final topic = TextEditingController();
  final notes = TextEditingController();
  final assetsDir = TextEditingController();
  Json conversation = {'addressByName': true, 'characterDepth': true};
  List<String> kokoroVoices = const [];
  bool busy = false;

  static const _lengthPresets = [
    (30, '30s'),
    (45, '45s'),
    (60, '1 min'),
    (90, '90s'),
    (120, '2 min'),
  ];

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
      try {
        final st = await api.settings();
        voices = (((st['kokoro'] as Json?)?['voices'] as List?) ?? const []).cast<String>();
      } on ApiException { /* ignore if settings unavailable */ }
      if (!mounted) return;
      setState(() {
        catalog = c;
        kokoroVoices = voices;
        if (widget.initialStyle != null) {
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
    } on ApiException catch (e) {
      if (mounted) setState(() => loadError = e.message);
    }
  }

  List<Json> get formats => ((catalog?['formats'] as List?) ?? []).cast<Json>();
  Json? get fmt => formats.where((f) => f['id'] == format).firstOrNull;
  bool get needsDrama => const ['drama', 'mythic', 'animated-story'].contains(format);

  void _pickFormat(String f) {
    format = f;
    final def = formats.where((x) => x['id'] == f).firstOrNull?['defaultStyle'] as String?;
    final ok = artStylesFor(catalog, f).map((s) => s['id']).toSet();
    if (style == null || !ok.contains(style)) style = def ?? (ok.isNotEmpty ? ok.first as String : null);
    if (!needsDrama) dramaStyle = null;
    if (f == 'drama' && dramaStyle == null) dramaStyle = 'revenge-reversal';
  }

  Future<void> create() async {
    final s = Scope.read(context);
    if (topic.text.trim().isEmpty) return toast(context, 'Give your video a title or topic first.', error: true);
    setState(() => busy = true);
    try {
      final p = await s.api!.createProject(
        format, topic.text.trim(),
        notes.text.trim().isEmpty ? null : notes.text.trim(),
        style: style, dramaStyle: dramaStyle,
        durationSeconds: durationSeconds,
        assetsDir: assetsDir.text.trim().isEmpty ? null : assetsDir.text.trim(),
        conversation: conversation,
      );
      await s.refreshProjects();
      await s.open(p['slug'] as String);
      if (!mounted) return;
      Navigator.of(context).pushReplacement(MaterialPageRoute(builder: (_) => const ProjectScreen()));
    } on ApiException catch (e) {
      if (mounted) {
        toast(context, e.message, error: true);
        setState(() => busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    if (catalog == null) {
      return Scaffold(
        appBar: AppBar(title: const StudioBrandTitle(subtitle: 'Step 0 · Create a short')),
        body: Center(
          child: loadError != null
              ? Padding(padding: const EdgeInsets.all(32), child: Text(loadError!, textAlign: TextAlign.center))
              : const CircularProgressIndicator(),
        ),
      );
    }
    final styles = artStylesFor(catalog, format);
    final sel = styles.where((s) => s['id'] == style).firstOrNull;
    final previewsInstalled = (catalog!['previews'] as Json?)?['installed'] == true;
    final summary = [if (sel != null) '${sel['label']}', '${fmt?['label'] ?? format}', '${durationSeconds}s'].join(' · ');
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: const StudioBrandTitle(subtitle: 'Step 0 · Create a short'),
      ),
      bottomNavigationBar: _CreateBar(busy: busy, summary: summary, onPressed: create),
      body: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(16, 12, 16, 28 + MediaQuery.of(context).viewInsets.bottom),
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 980),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const _StageHeader(),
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
                    for (final (sec, lbl) in _lengthPresets)
                      ChoiceChip(
                        label: Text(lbl),
                        selected: durationSeconds == sec && customSec.text.isEmpty,
                        onSelected: (_) => setState(() { durationSeconds = sec; customSec.clear(); }),
                      ),
                    SizedBox(
                      width: 112,
                      child: TextField(
                        controller: customSec,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(isDense: true, hintText: 'Custom (s)', contentPadding: EdgeInsets.symmetric(horizontal: 10, vertical: 8)),
                        onChanged: (v) {
                          final parsed = int.tryParse(v.trim());
                          if (parsed != null && parsed >= 10 && parsed <= 300) setState(() => durationSeconds = parsed);
                        },
                      ),
                    ),
                  ]),
                ]),
              ),
              const SizedBox(height: 16),
              Section(
                title: 'Format',
                help: 'The kind of story shapes how it is written, paced and drawn.',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  LayoutBuilder(builder: (c, box) {
                    final cols = box.maxWidth > 620 ? 2 : 1;
                    final w = (box.maxWidth - (cols - 1) * 10) / cols;
                    return Wrap(spacing: 10, runSpacing: 10, children: [
                      for (final f in formats)
                        SizedBox(width: w, child: _FormatTile(f: f, selected: format == f['id'], onTap: () => setState(() => _pickFormat(f['id'] as String)))),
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
              ),
              const SizedBox(height: 16),
              Section(
                title: 'Style & preview',
                help: 'Pick the look for your short. Watch a 5-second sample clip to see how each style moves before you choose.',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (sel != null) ...[
                    _StylePreviewCard(style: sel, previewsInstalled: previewsInstalled),
                    const SizedBox(height: 16),
                  ],
                  ArtStylePicker(
                    catalog: catalog!,
                    format: format,
                    selected: style,
                    recommended: fmt?['defaultStyle'] as String?,
                    onPick: (id) => setState(() => style = id),
                    onCatalogRefresh: _load,
                  ),
                ]),
              ),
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
                  Row(children: [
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
            ]),
          ),
        ),
      ),
    );
  }
}

/// Step 0 headline and the six-stage flow so the person sees where creating sits.
class _StageHeader extends StatelessWidget {
  const _StageHeader();

  static const _stages = [
    ('0', 'Create'),
    ('1', 'Script'),
    ('2', 'Voice'),
    ('3', 'Pictures'),
    ('4', 'Video'),
    ('5', 'Publish'),
  ];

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
            const Icon(Icons.add_circle_outline, color: Palette.seafoam),
            const SizedBox(width: 8),
            Text('Step 0 · Create a short', style: t.textTheme.labelLarge?.copyWith(color: Palette.seafoam, fontWeight: FontWeight.w800)),
          ]),
          const SizedBox(height: 6),
          Text('Start with a title and a style', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text(
            'Give your short a title, pick the look you like and watch its sample clip. Then the studio walks you through Script, Voice, Pictures, Video and Publish.',
            style: t.textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
          ),
          const SizedBox(height: 14),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (var i = 0; i < _stages.length; i++)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: i == 0 ? cs.primaryContainer.withValues(alpha: .7) : null,
                  borderRadius: BorderRadius.circular(99),
                  border: Border.all(color: i == 0 ? cs.primary : cs.outlineVariant, width: i == 0 ? 1.5 : 1),
                ),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(_stages[i].$1, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w800, color: i == 0 ? cs.primary : cs.onSurfaceVariant, fontFeatures: const [FontFeature.tabularFigures()])),
                  const SizedBox(width: 6),
                  Text(_stages[i].$2, style: TextStyle(fontSize: 12.5, fontWeight: i == 0 ? FontWeight.w800 : FontWeight.w600, color: i == 0 ? cs.onSurface : cs.onSurfaceVariant)),
                ]),
              ),
          ]),
        ]),
      ),
    );
  }
}

/// Prominent preview of the chosen style: poster, name, blurb and its looping short sample clip.
class _StylePreviewCard extends StatelessWidget {
  const _StylePreviewCard({required this.style, required this.previewsInstalled});
  final Json style;
  final bool previewsInstalled;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    final api = Scope.maybeOf(context)?.api;
    final id = '${style['id']}';
    final clipAsset = sampleStyleClip(style);
    final clipUrl = api != null && (style['hasPreview'] == true || previewsInstalled) ? api.stylePreviewUrl(id) : null;
    final hasClip = clipAsset != null || clipUrl != null;
    final poster = api != null && style['hasPoster'] == true
        ? Image.network(api.stylePosterUrl(id), fit: BoxFit.cover, errorBuilder: (_, _, _) => Image.asset('assets/styles/$id.webp', fit: BoxFit.cover))
        : Image.asset('assets/styles/$id.webp', fit: BoxFit.cover);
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

/// Sticky bottom bar with the Create action so it stays in reach while choosing a style.
class _CreateBar extends StatelessWidget {
  const _CreateBar({required this.busy, required this.summary, required this.onPressed});
  final bool busy;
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
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 980),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              child: Row(children: [
                Expanded(child: Text(summary, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
                const SizedBox(width: 12),
                FilledButton.icon(
                  onPressed: busy ? null : onPressed,
                  icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.arrow_forward, size: 18),
                  label: Text(busy ? 'Creating…' : 'Create short'),
                ),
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
