import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../style_picker.dart';
import '../presenter_picker.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../../widgets/look_try_card.dart';

const _mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp', 'mp4': 'video/mp4', 'webm': 'video/webm', 'mov': 'video/quicktime'};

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
    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.pictures, go: go, checklist: false),
        const SizedBox(height: 10),
        if (script != null) _LookTry(project: p),
        const Align(alignment: Alignment.centerLeft, child: Wrap(spacing: 8, runSpacing: 8, children: [StyleChip(), PresenterChip()])),
        const SizedBox(height: 14),
        const DirectionCard(),
        const SizedBox(height: 14),
        if (script == null)
          const Section(title: 'Pictures', help: 'Write the script first — each scene gets a picture.', child: SizedBox.shrink())
        else
          Section(
            title: 'Pictures per scene',
            help: 'Placeholder art is fine for a draft. For the real thing, make an image or short clip anywhere (any free generator, your phone, stock you have rights to) and upload it. Uploads are pinned: the studio never overwrites them.',
            child: LayoutBuilder(builder: (c, box) {
              final cols = box.maxWidth > 640 ? 3 : 2;
              final w = (box.maxWidth - (cols - 1) * 12) / cols;
              return Wrap(spacing: 12, runSpacing: 12, children: [
                for (final sc in (script['scenes'] as List).cast<Json>())
                  SizedBox(width: w, child: _Tile(
                    sc: sc,
                    asset: assets['${sc['id']}'] as Json?,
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
        Text('Tip: 9:16 portrait images (1080×1920) look best.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 8),
        StepChecklist(step: StepId.pictures, go: go),
      ])),
    ]);
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.sc, required this.asset, required this.url, required this.onUpload, required this.onRemove});
  final Json sc;
  final Json? asset;
  final String url;
  final VoidCallback onUpload;
  final Future<void> Function() onRemove;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    final ext = asset?['ext'] as String?;
    final isVideo = ext != null && {'mp4', 'webm', 'mov'}.contains(ext);
    final prompt = '${(sc['visual'] as Json)['prompt']}';
    Widget pic;
    if (asset == null) {
      pic = Container(
        decoration: BoxDecoration(
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [const Color(0xFF0A1626), const Color(0xFF0E5B66).withValues(alpha: .85)]),
        ),
        padding: const EdgeInsets.all(10),
        child: Center(child: Text(prompt, maxLines: 6, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: t.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic, color: const Color(0xFFBFEEE8)))),
      );
    } else if (isVideo) {
      pic = Container(color: cs.surfaceContainerHighest, child: const Center(child: Icon(Icons.videocam, size: 36)));
    } else {
      pic = Image.network(url, fit: BoxFit.cover, errorBuilder: (_, _, _) => const Center(child: Icon(Icons.broken_image_outlined)));
    }
    final pinned = asset?['source'] == 'upload';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: pinned ? Palette.ok.withValues(alpha: .6) : Palette.seafoam.withValues(alpha: .28)),
        ),
        child: ClipRRect(borderRadius: BorderRadius.circular(13), child: AspectRatio(aspectRatio: 9 / 14, child: Stack(fit: StackFit.expand, children: [
          pic,
          Positioned(left: 8, top: 8, child: Pill('Scene ${sc['id']}', color: const Color(0xFFBFEEE8))),
          if (pinned) const Positioned(right: 8, top: 8, child: Pill('Pinned', color: Palette.ok, icon: Icons.push_pin)),
        ]))),
      ),
      const SizedBox(height: 8),
      Row(children: [
        Expanded(child: OutlinedButton(onPressed: onUpload, child: Text(asset == null ? 'Upload' : 'Replace'))),
        PopupMenuButton<String>(
          tooltip: 'More',
          onSelected: (v) { if (v == 'copy') { copyText(context, prompt, 'Picture idea copied'); } else { onRemove(); } },
          itemBuilder: (_) => [
            const PopupMenuItem(value: 'copy', child: Text('Copy the picture idea')),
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
