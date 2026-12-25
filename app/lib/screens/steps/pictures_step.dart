import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../../widgets/video_opener.dart';
import '../create_short_page.dart';
import '../presenter_picker.dart';
import '../project_screen.dart';
import '../sheets.dart';
import '../step_guide.dart';
import '../../widgets/style_customize_card.dart';

const _mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp', 'gif': 'image/gif', 'mp4': 'video/mp4', 'webm': 'video/webm', 'mov': 'video/quicktime'};

class PicturesStep extends StatelessWidget {
  const PicturesStep({super.key, required this.go});
  final void Function(StepId) go;

  Future<void> upload(BuildContext context, String scene) async {
    final s = Scope.read(context);
    final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: _mime.keys.toList());
    if (f == null) return;
    final mime = _mime[(f.extension ?? '').toLowerCase()];
    if (mime == null) return;
    try {
      await s.api!.uploadAsset(s.slug!, scene, await f.readAsBytes(), mime);
      s.mediaVersion++;
      await s.reload();
      if (context.mounted) toast(context, 'Pinned your file to scene $scene');
    } on ApiException catch (e) {
      if (context.mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final script = p['script'] as Json?;
    final assets = (p['assets'] as Json?) ?? {};
    final frames = ((p['frames'] as List?) ?? const []).cast<String>().toSet();
    final videoGuides = (p['videoGuides'] as Json?) ?? {};
    final imageGuides = p['imageGuides'] as Json?;
    final imageScenes = (imageGuides?['scenes'] as Json?) ?? {};
    final hasImageGen = imageGuides?['hasImageGenerator'] == true;
    final castSheet = imageGuides?['castSheetPrompt'] as String?;
    final allBriefs = imageGuides?['allMarkdown'] as String?;
    final art = p['artStyle'] as Json?;
    final needsPictures = art?['graphics'] != 'code';
    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.pictures, go: go, checklist: false),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const PresenterChip(),
          Pill(needsPictures ? 'Needs pictures' : 'Drawn by code', color: needsPictures ? Palette.warn : Palette.ok, icon: needsPictures ? Icons.image_outlined : Icons.auto_awesome),
          if (script != null)
            FilledButton.tonalIcon(
              onPressed: s.busy ? null : () => runStage(context, 'visuals'),
              icon: const Icon(Icons.auto_awesome, size: 16),
              label: Text(needsPictures ? 'Make the pictures' : 'Draw the pictures'),
            ),
        ]),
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
        const _MediaFolderCard(),
        const SizedBox(height: 14),
        if (s.proMode) ...[
          const StyleCustomizeCard(),
          const SizedBox(height: 14),
          const DirectionCard(),
          const SizedBox(height: 14),
        ],
        if (script == null)
          const Section(title: 'Pictures', help: 'Write the script first — each scene gets a picture.', child: SizedBox.shrink())
        else
          Section(
            title: 'Pictures and clips per scene',
            help: needsPictures
                ? 'This look expects pictures or short clips. Attach a folder above, upload images, GIFs or clips per scene, or let the studio make still pictures.'
                : 'This look draws itself in code, and you can still upload or match your own image, GIF or clip on any scene to show it there instead.',
            child: LayoutBuilder(builder: (c, box) {
              final scenes = (script['scenes'] as List).cast<Json>();
              final pinnedCount = scenes.where((sc) {
                final src = (assets['${sc['id']}'] as Json?)?['source'];
                return src == 'upload' || src == 'folder';
              }).length;
              final genCount = scenes.where((sc) {
                final id = '${sc['id']}';
                final src = (assets[id] as Json?)?['source'];
                return (src != 'upload' && src != 'folder') && (src == 'generated' || src == 'graphic' || frames.contains(id));
              }).length;
              final emptyCount = scenes.length - pinnedCount - genCount;
              final cols = box.maxWidth > 640 ? 3 : 2;
              final w = (box.maxWidth - (cols - 1) * 12) / cols;
              return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: Wrap(spacing: 8, runSpacing: 6, children: [
                    Pill('$pinnedCount pinned (yours)', color: Palette.ok, icon: Icons.push_pin),
                    Pill('$genCount generated', color: Palette.seafoam, icon: Icons.auto_awesome),
                    if (emptyCount > 0) Pill('$emptyCount empty', color: Palette.warn, icon: Icons.image_outlined),
                  ]),
                ),
                Wrap(spacing: 12, runSpacing: 12, children: [
                  for (final sc in scenes)
                    SizedBox(width: w, child: _Tile(
                      sc: sc,
                      asset: assets['${sc['id']}'] as Json?,
                      frameUrl: frames.contains('${sc['id']}') ? s.api!.frameUrl(s.slug!, '${sc['id']}', s.mediaVersion) : null,
                      guide: videoGuides['${sc['id']}'] as Json?,
                      imageGuide: imageScenes['${sc['id']}'] as Json?,
                      url: s.api!.assetUrl(s.slug!, '${sc['id']}', s.mediaVersion),
                      onUpload: () => upload(context, '${sc['id']}'),
                      onRemove: () async {
                        try {
                          await s.api!.removeAsset(s.slug!, '${sc['id']}');
                          s.mediaVersion++;
                          await s.reload();
                          if (context.mounted) toast(context, 'Removed your file from scene ${sc['id']}');
                        } on ApiException catch (e) {
                          if (context.mounted) toast(context, e.message, error: true);
                        }
                      },
                    )),
                ]),
              ]);
            }),
          ),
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

class _Tile extends StatelessWidget {
  const _Tile({required this.sc, required this.asset, required this.frameUrl, required this.guide, this.imageGuide, required this.url, required this.onUpload, required this.onRemove});
  final Json sc;
  final Json? asset;
  final String? frameUrl;
  final Json? guide;
  final Json? imageGuide;
  final String url;
  final VoidCallback onUpload;
  final Future<void> Function() onRemove;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    final ext = asset?['ext'] as String?;
    final isVideo = ext != null && {'mp4', 'webm', 'mov'}.contains(ext);
    final idea = '${(sc['visual'] as Json)['prompt']}';
    final clipGuideText = guide?['prompt'] as String?;
    final fullImageBrief = imageGuide?['prompt'] as String?;
    final copyBody = clipGuideText ?? fullImageBrief ?? idea;
    final copyTip = clipGuideText != null ? 'Copy clip guide' : fullImageBrief != null ? 'Copy full scene brief' : 'Copy the picture idea';
    final copyDone = clipGuideText != null ? 'Clip guide copied' : fullImageBrief != null ? 'Full scene brief copied' : 'Picture idea copied';
    final source = asset?['source'] as String?;
    final pinned = source == 'upload' || source == 'folder';
    final isGraphic = source == 'graphic';
    final isGeneratedImage = source == 'generated';
    final generated = isGeneratedImage || isGraphic || (asset == null && frameUrl != null);
    final placeholder = Container(
      decoration: BoxDecoration(
        gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [const Color(0xFF0A1626), const Color(0xFF0E5B66).withValues(alpha: .85)]),
      ),
      padding: const EdgeInsets.all(10),
      child: Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          if (isGraphic) ...[
            const Icon(Icons.auto_awesome, color: Palette.seafoam, size: 28),
            const SizedBox(height: 6),
            Text('Animated diagram drawn', style: t.textTheme.labelSmall?.copyWith(color: Palette.seafoam, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
          ] else if (clipGuideText != null) ...[
            const Icon(Icons.videocam_outlined, color: Color(0xFFFFD166), size: 28),
            const SizedBox(height: 6),
            Text('Needs a ${guide?['durationSeconds'] ?? 4}s clip', style: t.textTheme.labelSmall?.copyWith(color: const Color(0xFFFFD166), fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
          ],
          Text(clipGuideText ?? idea, maxLines: 5, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: t.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic, color: const Color(0xFFBFEEE8))),
        ]),
      ),
    );
    Widget pic;
    if (isGraphic && frameUrl != null) {
      pic = Image.network(frameUrl!, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder);
    } else if (isGraphic) {
      pic = placeholder;
    } else if (asset == null && frameUrl != null) {
      pic = Image.network(frameUrl!, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder);
    } else if (asset == null) {
      pic = placeholder;
    } else if (isVideo) {
      pic = InkWell(
        onTap: () async {
          final opened = await openExternalUrl(url);
          if (!opened && context.mounted) {
            await copyText(context, url, 'Clip link copied — open in your browser to preview');
          }
        },
        child: Container(
          color: cs.surfaceContainerHighest,
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.play_circle_outline, size: 40, color: Palette.seafoam),
              const SizedBox(height: 6),
              Text('Tap to preview clip', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            ]),
          ),
        ),
      );
    } else {
      pic = Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => frameUrl != null ? Image.network(frameUrl!, fit: BoxFit.cover, errorBuilder: (_, _, _) => placeholder) : const Center(child: Icon(Icons.broken_image_outlined)));
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: pinned ? Palette.ok.withValues(alpha: .6) : clipGuideText != null && asset == null ? Palette.warn : Palette.seafoam.withValues(alpha: .28)),
        ),
        child: ClipRRect(borderRadius: BorderRadius.circular(13), child: AspectRatio(aspectRatio: 9 / 14, child: Stack(fit: StackFit.expand, children: [
          pic,
          Positioned(
            left: 8, bottom: 8,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: Colors.black.withValues(alpha: .76), borderRadius: BorderRadius.circular(99)),
              child: Text('Scene ${sc['id']}', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
            ),
          ),
          if (pinned)
            Positioned(
              right: 8, top: 8,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: Colors.black.withValues(alpha: .76), borderRadius: BorderRadius.circular(99)),
                child: const Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.push_pin, size: 12, color: Palette.ok),
                  SizedBox(width: 4),
                  Text('Pinned', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                ]),
              ),
            ),
          if (!pinned && generated)
            Positioned(
              right: 8, top: 8,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: Colors.black.withValues(alpha: .76), borderRadius: BorderRadius.circular(99)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.auto_awesome, size: 12, color: Palette.seafoam),
                  const SizedBox(width: 4),
                  Text(isGraphic && frameUrl == null ? 'Diagram' : 'Generated', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
                ]),
              ),
            ),
          if (ext == 'gif')
            Positioned(
              right: 8, bottom: 8,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(color: Colors.black.withValues(alpha: .76), borderRadius: BorderRadius.circular(99)),
                child: const Text('GIF', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
              ),
            ),
        ]))),
      ),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: onUpload, child: Text(pinned ? 'Replace' : (clipGuideText != null ? 'Upload clip' : (generated ? 'Replace' : 'Upload'))))),
        IconButton(
          tooltip: copyTip,
          icon: const Icon(Icons.copy_outlined, size: 18),
          visualDensity: VisualDensity.compact,
          onPressed: () => copyText(context, copyBody, copyDone),
        ),
        if (pinned)
          PopupMenuButton<String>(
            tooltip: 'More',
            onSelected: (_) => onRemove(),
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'remove', child: Text('Remove my file')),
            ],
          ),
      ]),
    ]);
  }
}
