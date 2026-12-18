import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/conversation_options.dart';
import 'project_screen.dart';
import 'style_picker.dart';

/// Guided creation: 1 what kind of video → 2 how it looks → 3 what kind of story (dramas) → 4 what it's about.
class NewProjectSheet extends StatefulWidget {
  const NewProjectSheet({super.key});
  @override
  State<NewProjectSheet> createState() => _NewProjectSheetState();
}

class _NewProjectSheetState extends State<NewProjectSheet> {
  Json? catalog;
  String? loadError;
  String format = 'explainer';
  String? style;
  String? dramaStyle;
  final topic = TextEditingController();
  final notes = TextEditingController();
  final assetsDir = TextEditingController();
  Json conversation = {'addressByName': true, 'characterDepth': true};
  List<String> kokoroVoices = const [];
  bool busy = false;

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
      setState(() { catalog = c; kokoroVoices = voices; _pickFormat(format); });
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
    if (topic.text.trim().isEmpty) return toast(context, 'Give your video a topic first.', error: true);
    setState(() => busy = true);
    try {
      final p = await s.api!.createProject(
        format, topic.text.trim(),
        notes.text.trim().isEmpty ? null : notes.text.trim(),
        style: style, dramaStyle: dramaStyle,
        assetsDir: assetsDir.text.trim().isEmpty ? null : assetsDir.text.trim(),
        conversation: conversation,
      );
      await s.refreshProjects();
      if (!mounted) return;
      Navigator.pop(context);
      Navigator.push(context, MaterialPageRoute(builder: (_) => const ProjectScreen()));
      await s.open(p['slug'] as String);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    if (catalog == null) {
      return Padding(
        padding: const EdgeInsets.all(32),
        child: Center(child: loadError != null ? Text(loadError!) : const CircularProgressIndicator()),
      );
    }
    var step = 0;
    String n() => '${++step}';
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('New video', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 10),
          _StepTitle('${n()} · What kind of video?'),
          LayoutBuilder(builder: (c, box) {
            final cols = box.maxWidth > 620 ? 2 : 1;
            final w = (box.maxWidth - (cols - 1) * 10) / cols;
            return Wrap(spacing: 10, runSpacing: 10, children: [
              for (final f in formats)
                SizedBox(width: w, child: _FormatTile(f: f, selected: format == f['id'], onTap: () => setState(() => _pickFormat(f['id'] as String)))),
            ]);
          }),
          const SizedBox(height: 18),
          _StepTitle('${n()} · How should it look?'),
          ArtStylePicker(catalog: catalog!, format: format, selected: style, recommended: fmt?['defaultStyle'] as String?, onPick: (id) => setState(() => style = id), onCatalogRefresh: _load),
          if (needsDrama) ...[
            const SizedBox(height: 18),
            _StepTitle('${n()} · What kind of story?', optional: format != 'drama'),
            DramaStylePicker(catalog: catalog!, selected: dramaStyle, allowNone: format != 'drama', onPick: (id) => setState(() => dramaStyle = id)),
          ],
          const SizedBox(height: 18),
          _StepTitle('${n()} · What is it about?'),
          TextField(controller: topic, decoration: InputDecoration(hintText: format == 'drama' ? 'The premise in one line' : 'One clear topic'), textInputAction: TextInputAction.next),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 4, children: [
            for (final i in ideas[format] ?? const <String>[]) ActionChip(label: Text(i, style: const TextStyle(fontSize: 12)), onPressed: () => setState(() => topic.text = i)),
          ]),
          const SizedBox(height: 12),
          TextField(controller: notes, maxLines: 2, decoration: InputDecoration(labelText: 'Notes for the writer (optional)', hintText: fmt?['factual'] == true ? 'audience, device/platform, sources to use, things to avoid' : 'tone, characters, things to avoid')),
          const SizedBox(height: 12),
          ConversationOptionsCard(
            value: conversation,
            artStyle: artStylesFor(catalog, format).where((s) => s['id'] == style).firstOrNull,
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
          const SizedBox(height: 18),
          SizedBox(width: double.infinity, child: FilledButton(onPressed: busy ? null : create, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Create and start'))),
        ]),
      ),
    );
  }
}

class _StepTitle extends StatelessWidget {
  const _StepTitle(this.text, {this.optional = false});
  final String text;
  final bool optional;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Row(children: [
          Text(text, style: Theme.of(context).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
          if (optional) ...[const SizedBox(width: 8), const Pill('optional')],
        ]),
      );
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
