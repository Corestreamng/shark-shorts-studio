import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../../widgets/look_try_card.dart';
import '../create_short_page.dart';
import '../presenter_picker.dart';
import '../project_screen.dart';
import '../sheets.dart';
import 'scene_studio.dart';
import '../style_picker.dart';
import '../step_guide.dart';
import '../../widgets/style_customize_card.dart';

class PicturesStep extends StatelessWidget {
  const PicturesStep({super.key, required this.go});
  final void Function(StepId) go;

  /// Try another look on the first scene before switching to it.
  List<Widget> _lookTry(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project!;
    final format = formatIdOf(p['format']);
    final current = '${(p['artStyle'] as Json?)?['id'] ?? ''}';
    final styles = ((s.catalog?['artStyles'] as List?) ?? const []).cast<Json>().where((x) => (x['formats'] as List?)?.contains(format) ?? true).toList();
    if (styles.length < 2 || !styles.any((x) => x['id'] == current)) return const [];
    return [
      Card(
        margin: EdgeInsets.zero,
        clipBehavior: Clip.antiAlias,
        child: ExpansionTile(
          title: const Text('Try another look'),
          subtitle: const Text('See your first scene in it before you switch'),
          shape: const Border(),
          childrenPadding: const EdgeInsets.all(12),
          children: [
            LookTryCard(
              key: ValueKey('${s.slug} $current'),
              styles: styles,
              currentId: current,
              request: (id, peek) => s.api!.previewRequest(s.slug!, kind: 'look', style: id, peek: peek),
              poll: () => s.api!.job(s.slug!),
              imageUrl: (key) => s.api!.previewUrl(s.slug!, key, 'look'),
              onUse: (id) async {
                await s.api!.setStyles(s.slug!, style: id);
                await s.reload();
              },
            ),
          ],
        ),
      ),
      const SizedBox(height: 14),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final script = p['script'] as Json?;
    final imageGuides = p['imageGuides'] as Json?;
    final hasImageGen = imageGuides?['hasImageGenerator'] == true;
    final castSheet = imageGuides?['castSheetPrompt'] as String?;
    final allBriefs = imageGuides?['allMarkdown'] as String?;
    final art = p['artStyle'] as Json?;
    final needsPictures = art?['graphics'] != 'code';
    // One continuous film has no picture per scene: drawing it again changes nothing, so say where it shows.
    final pictures = p['pictures'] as Json?;
    final film = pictures?['film'] == true;
    final filmReady = film && pictures?['filmReady'] == true;
    final views = [for (final sc in ((script?['scenes'] as List?) ?? const []).cast<Json>()) SceneArtView.of(s, sc)];
    final allDrawn = !film && views.isNotEmpty && views.every((v) => v.kind != 'none' && !v.outdated && v.openNotes.isEmpty);
    // The drawings move with the voice, so before there is one they can't be shown.
    final waitsForVoice = allDrawn && p['timing'] == null && views.any((v) => v.kind == 'drawn');
    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.pictures, go: go, checklist: false),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const StyleChip(),
          const PresenterChip(),
          if (needsPictures || s.proMode) Pill(needsPictures ? 'Needs pictures' : 'Drawn by code', color: needsPictures ? Palette.warn : Palette.ok, icon: needsPictures ? Icons.image_outlined : Icons.auto_awesome),
        ]),
        if (filmReady) ...[
          const SizedBox(height: 12),
          Section(
            title: 'Your film is drawn',
            help: 'This look is one continuous film. Below is a frame from each scene, and you see it move when you make the video.',
            child: FilledButton.icon(onPressed: () => go(StepId.video), icon: const Icon(Icons.arrow_forward, size: 18), label: const Text('Go to Video')),
          ),
        ] else if (allDrawn) ...[
          const SizedBox(height: 12),
          Section(
            title: 'Your pictures are ready',
            help: waitsForVoice
                ? 'Every scene is drawn. The drawings move with the voice, so record the voice to see them.'
                : 'Every scene has its picture. To change one, tap it below.',
            child: FilledButton.icon(
              onPressed: () => go(waitsForVoice ? StepId.voice : StepId.video),
              icon: const Icon(Icons.arrow_forward, size: 18),
              label: Text(waitsForVoice ? 'Go to Voice' : 'Go to Video'),
            ),
          ),
        ] else if (script != null) ...[
          const SizedBox(height: 12),
          SizedBox(
            width: double.infinity,
            child: FilledButton.icon(
              onPressed: s.busy ? null : () => runStage(context, 'visuals'),
              icon: const Icon(Icons.auto_awesome, size: 18),
              label: Text(film ? 'Draw the film' : needsPictures ? 'Make the pictures' : 'Draw the pictures'),
            ),
          ),
        ],
        const SizedBox(height: 14),
        if (script != null && needsPictures && !hasImageGen) ...[
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: Palette.warn.withValues(alpha: .10),
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: Palette.warn.withValues(alpha: .45)),
            ),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const Icon(Icons.copy_all_outlined, color: Palette.warn, size: 20),
                const SizedBox(width: 8),
                Expanded(child: Text('Copy full scene briefs into your image app', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800))),
              ]),
              const SizedBox(height: 6),
              Text(
                'No automatic picture maker is connected yet. Every Copy button below includes the locked look, full story flow, previous/next scene cues, and character details so your pictures stay consistent.\n'
                'Best results: make the reference sheet and Scene 1 first, then attach them when making later scenes. Save files as s1.png, s2.png... and use Match and pin files above.',
                style: t.textTheme.bodySmall?.copyWith(height: 1.45),
              ),
              const SizedBox(height: 10),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (castSheet != null && castSheet.isNotEmpty)
                  FilledButton.tonalIcon(
                    onPressed: () => copyText(context, castSheet, 'Reference sheet instructions copied'),
                    icon: const Icon(Icons.palette_outlined, size: 16),
                    label: const Text('Copy reference sheet'),
                  ),
                if (allBriefs != null && allBriefs.isNotEmpty)
                  OutlinedButton.icon(
                    onPressed: () => copyText(context, allBriefs, 'All scene briefs copied'),
                    icon: const Icon(Icons.copy_all, size: 16),
                    label: const Text('Copy all briefs'),
                  ),
                TextButton.icon(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => CreateShortPage(editSlug: s.slug, initialBrief: p['brief'] as Json?),
                  )),
                  icon: const Icon(Icons.auto_awesome, size: 16),
                  label: const Text('Switch to a drawn look'),
                ),
              ]),
            ]),
          ),
          const SizedBox(height: 14),
        ],
        if (script == null)
          const Section(title: 'Pictures', help: 'Write the script first — each scene gets a picture.', child: SizedBox.shrink())
        else
          Section(
            title: 'Pictures and clips per scene',
            help: film ? 'Want your own picture or clip for a scene? Tap it and upload the file.' : 'Tap a scene to see it large, say what should change, redraw it, or use your own file.',
            child: _SceneGrid(script: script),
          ),
        const SizedBox(height: 14),
        if (script != null) ..._lookTry(context),
        if (s.proMode && !s.isSaas) Card(
          margin: EdgeInsets.zero,
          clipBehavior: Clip.antiAlias,
          child: ExpansionTile(
            title: const Text('Project media folder'),
            subtitle: const Text('Use your own screenshots, images or clips from a folder'),
            shape: const Border(),
            children: const [_MediaFolderCard()],
          ),
        ),
        const SizedBox(height: 14),
        if (s.proMode) ...[
          const StyleCustomizeCard(),
          const SizedBox(height: 14),
          const DirectionCard(),
          const SizedBox(height: 14),
        ],
        const SizedBox(height: 8),
        Text('Tip: 9:16 portrait images, GIFs or clips (1080×1920) fit best.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 8),
        StepChecklist(step: StepId.pictures, go: go),
      ])),
    ]);
  }
}

class _MediaFolderCard extends StatefulWidget {
  const _MediaFolderCard();
  @override
  State<_MediaFolderCard> createState() => _MediaFolderCardState();
}

class _MediaFolderCardState extends State<_MediaFolderCard> {
  final dirCtrl = TextEditingController();
  Json? scan;
  bool busy = false;
  String? loadedSlug;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final s = Scope.of(context);
    if (s.slug != loadedSlug) {
      loadedSlug = s.slug;
      final brief = s.project?['brief'] as Json?;
      dirCtrl.text = '${brief?['assetsDir'] ?? ''}';
      scan = null;
    }
  }

  @override
  void dispose() {
    dirCtrl.dispose();
    super.dispose();
  }

  Future<void> _scan({bool importAll = false}) async {
    final s = Scope.read(context);
    final dir = dirCtrl.text.trim();
    if (dir.isEmpty) return toast(context, 'Choose or enter a folder path first.', error: true);
    setState(() => busy = true);
    try {
      if (importAll) {
        await s.api!.setMediaFolders(s.slug!, assetsDir: dir);
      }
      final res = await s.api!.scanAssetsFolder(s.slug!, dir: dir);
      if (importAll) {
        final r = await s.api!.importProjectAssets(s.slug!, assetsDir: dir);
        s.mediaVersion++;
        await s.reload();
        if (mounted) toast(context, 'Matched and pinned ${r['imported']} file(s) from the folder');
      }
      if (mounted) setState(() => scan = res);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final files = ((scan?['files'] as List?) ?? const []).cast<Json>();
    final guides = ((scan?['guides'] as List?) ?? const []).cast<Json>();
    final matches = ((scan?['matches'] as List?) ?? const []).cast<Json>();
    return Section(
      title: 'Project media folder',
      help: 'Point to a folder of screenshots, images, GIFs, video clips or .md guides. Your files always win over generated art.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: double.infinity,
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: .45),
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
          ),
          child: const Text(
            'How folders & uploads work:\n'
            '1. Name files like s1.png, s2.mp4 (or describe them in the filename) and click Match and pin files.\n'
            '2. Matched or uploaded scenes are Pinned — the studio skips them and never overwrites them.\n'
            '3. Any empty scene slots are filled automatically with generated pictures or animated diagrams.',
            style: TextStyle(fontSize: 12, height: 1.45),
          ),
        ),
        Row(children: [
          Expanded(child: TextField(controller: dirCtrl, decoration: const InputDecoration(labelText: 'Folder path', hintText: '/path/to/images-or-clips'))),
          if (!kIsWeb) ...[
            const SizedBox(width: 8),
            IconButton(
              tooltip: 'Browse folder…',
              icon: const Icon(Icons.folder_open),
              onPressed: busy ? null : () async {
                final picked = await FilePicker.pickDirectory();
                if (picked != null && picked.scheme != 'content') {
                  setState(() => dirCtrl.text = picked.scheme == 'file' ? picked.toFilePath() : picked.toString());
                }
              },
            ),
          ],
        ]),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(onPressed: busy ? null : () => _scan(), icon: const Icon(Icons.search), label: const Text('Check folder')),
          FilledButton.tonalIcon(onPressed: busy ? null : () => _scan(importAll: true), icon: const Icon(Icons.playlist_add_check), label: const Text('Match and pin files')),
        ]),
        if (scan != null) ...[
          const SizedBox(height: 10),
          Text('Found ${files.length} media file(s) and ${guides.length} guide(s) · ${matches.length} scene match(es).', style: Theme.of(context).textTheme.bodySmall),
        ],
      ]),
    );
  }
}

class _SceneGrid extends StatelessWidget {
  const _SceneGrid({required this.script});
  final Json script;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final views = [for (final sc in (script['scenes'] as List).cast<Json>()) SceneArtView.of(s, sc)];
    final film = s.project?['pictures']?['film'] == true;
    final mine = views.where((v) => v.mine).length;
    final made = views.where((v) => v.kind == 'drawn' || v.kind == 'generated').length;
    final empty = film ? 0 : views.length - mine - made;
    final outdated = views.where((v) => v.outdated).length;
    final comments = views.fold<int>(0, (n, v) => n + v.openNotes.length);
    final missingPreview = views.any((v) => (v.kind == 'drawn' || (film && v.kind == 'none' && s.project?['pictures']?['filmReady'] == true)) && (v.previewUrl == null || v.previewOld));
    final voiced = s.project?['timing'] != null;
    return LayoutBuilder(builder: (c, box) {
      final cols = box.maxWidth > 640 ? 3 : 2;
      final w = (box.maxWidth - (cols - 1) * 12) / cols;
      return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            if (mine > 0) Pill('$mine yours', color: Palette.ok, icon: Icons.push_pin),
            if (made > 0) Pill('$made made for you', color: Palette.seafoam, icon: Icons.auto_awesome),
            if (empty > 0) Pill('$empty not drawn yet', color: Palette.warn, icon: Icons.image_outlined),
            if (outdated > 0) Pill('$outdated out of date', color: Palette.warn, icon: Icons.update),
            if (comments > 0) Pill('$comments comment${comments == 1 ? '' : 's'} to apply', color: Palette.warn, icon: Icons.comment_outlined),
            if (missingPreview && voiced)
              TextButton.icon(onPressed: s.busy ? null : () => runStage(context, 'stills'), icon: const Icon(Icons.visibility_outlined, size: 16), label: const Text('Show how they look')),
          ]),
        ),
        Wrap(spacing: 12, runSpacing: 16, children: [
          for (var i = 0; i < views.length; i++) SizedBox(width: w, child: SceneTile(view: views[i], number: i + 1)),
        ]),
      ]);
    });
  }
}
