import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../style_picker.dart';
import '../presenter_picker.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../../widgets/look_try_card.dart';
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
    final videoGuides = (p['videoGuides'] as Json?) ?? {};
    final art = p['artStyle'] as Json?;
    final needsPictures = art?['graphics'] != 'code';
    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.pictures, go: go, checklist: false),
        const SizedBox(height: 10),
        if (script != null) _LookTry(project: p),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          const StyleChip(),
          const PresenterChip(),
          Pill(needsPictures ? 'Needs pictures' : 'Drawn by code', color: needsPictures ? Palette.warn : Palette.ok, icon: needsPictures ? Icons.image_outlined : Icons.auto_awesome),
        ]),
        const SizedBox(height: 14),
        const _MediaFolderCard(),
        const SizedBox(height: 14),
        const StyleCustomizeCard(),
        const SizedBox(height: 14),
        const DirectionCard(),
        const SizedBox(height: 14),
        if (script == null)
          const Section(title: 'Pictures', help: 'Write the script first — each scene gets a picture.', child: SizedBox.shrink())
        else
          Section(
            title: 'Pictures and clips per scene',
            help: needsPictures
                ? 'This look expects pictures or short clips. Attach a folder above, upload images, GIFs or clips per scene, or let the studio make still pictures.'
                : 'This look draws itself in code, and you can still upload or match your own image, GIF or clip on any scene to show it there instead.',
            child: LayoutBuilder(builder: (c, box) {
              final cols = box.maxWidth > 640 ? 3 : 2;
              final w = (box.maxWidth - (cols - 1) * 12) / cols;
              return Wrap(spacing: 12, runSpacing: 12, children: [
                for (final sc in (script['scenes'] as List).cast<Json>())
                  SizedBox(width: w, child: _Tile(
                    sc: sc,
                    asset: assets['${sc['id']}'] as Json?,
                    guide: videoGuides['${sc['id']}'] as Json?,
                    url: s.api!.assetUrl(s.slug!, '${sc['id']}', s.mediaVersion),
                    onUpload: () => upload(context, '${sc['id']}'),
                    onRemove: () async {
                      await s.api!.removeAsset(s.slug!, '${sc['id']}');
                      s.mediaVersion++;
                      await s.reload();
                    },
                  )),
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
      await s.api!.setMediaFolders(s.slug!, assetsDir: dir);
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
      help: 'Point to a folder of screenshots, images, GIFs, video clips or .md guides. Matching files are pinned to scenes for any look.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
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
  const _Tile({required this.sc, required this.asset, required this.guide, required this.url, required this.onUpload, required this.onRemove});
  final Json sc;
  final Json? asset;
  final Json? guide;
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
    Widget pic;
    if (asset == null) {
      pic = Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [const Color(0xFF0A1626), const Color(0xFF0E5B66).withValues(alpha: .85)]),
        ),
        padding: const EdgeInsets.all(10),
        child: Center(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            if (clipGuideText != null) ...[
              const Icon(Icons.videocam_outlined, color: Color(0xFFFFD166), size: 28),
              const SizedBox(height: 6),
              Text('Needs a ${guide?['durationSeconds'] ?? 4}s clip', style: t.textTheme.labelSmall?.copyWith(color: const Color(0xFFFFD166), fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
            ],
            Text(clipGuideText ?? idea, maxLines: 5, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: t.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic, color: const Color(0xFFBFEEE8))),
          ]),
        ),
      );
    } else if (isVideo) {
      pic = Container(color: cs.surfaceContainerHighest, child: const Center(child: Icon(Icons.videocam, size: 36)));
    } else {
      pic = Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => const Center(child: Icon(Icons.broken_image_outlined)));
    }
    final pinned = asset?['source'] == 'upload' || asset?['source'] == 'folder';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: pinned ? Palette.ok.withValues(alpha: .6) : clipGuideText != null && asset == null ? Palette.warn : Palette.seafoam.withValues(alpha: .28)),
        ),
        child: ClipRRect(borderRadius: BorderRadius.circular(13), child: AspectRatio(aspectRatio: 9 / 14, child: Stack(fit: StackFit.expand, children: [
          pic,
          Positioned(left: 8, top: 8, child: Pill('Scene ${sc['id']}', color: const Color(0xFFBFEEE8))),
          if (pinned) const Positioned(right: 8, top: 8, child: Pill('Pinned', color: Palette.ok, icon: Icons.push_pin)),
          if (ext == 'gif') const Positioned(left: 8, bottom: 8, child: Pill('GIF', color: Colors.white)),
        ]))),
      ),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: onUpload, child: Text(asset == null ? (clipGuideText != null ? 'Upload clip' : 'Upload') : 'Replace'))),
        PopupMenuButton<String>(
          tooltip: 'More',
          onSelected: (v) { if (v == 'copy') { copyText(context, clipGuideText ?? idea, clipGuideText != null ? 'Clip guide copied' : 'Picture idea copied'); } else { onRemove(); } },
          itemBuilder: (_) => [
            PopupMenuItem(value: 'copy', child: Text(clipGuideText != null ? 'Copy clip guide' : 'Copy the picture idea')),
            if (asset != null) const PopupMenuItem(value: 'remove', child: Text('Remove my file')),
          ],
        ),
      ]),
    ]);
  }
}

/// Connects the "Try a look" card to the engine for this project.
class _LookTry extends StatefulWidget {
  const _LookTry({required this.project});
  final Json project;
  @override
  State<_LookTry> createState() => _LookTryState();
}

class _LookTryState extends State<_LookTry> {
  Json? catalog;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final c = await Scope.read(context).api!.catalog();
      if (mounted) setState(() => catalog = c);
    } on ApiException {
      // the card simply stays hidden
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final fmt = '${(widget.project['format'] as Json?)?['id'] ?? ''}';
    final styles = artStylesFor(catalog, fmt);
    if (styles.isEmpty) return const SizedBox.shrink();
    final slug = s.slug!;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: LookTryCard(
        styles: styles,
        currentId: '${(widget.project['artStyle'] as Json?)?['id'] ?? ''}',
        request: (id, peek) => s.api!.previewRequest(slug, kind: 'look', style: id, peek: peek),
        poll: () => s.api!.job(slug),
        imageUrl: (key) => s.api!.previewUrl(slug, key, 'look'),
        onUse: (id) async {
          await s.api!.setStyles(slug, style: id);
          await s.reload();
        },
      ),
    );
  }
}
