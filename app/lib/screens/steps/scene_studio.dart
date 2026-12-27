import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../state.dart';
import '../../widgets/common.dart';
import '../../widgets/downloads_card.dart';
import 'video_step.dart';
import '../sheets.dart';

const _mime = {'png': 'image/png', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'webp': 'image/webp', 'gif': 'image/gif', 'mp4': 'video/mp4', 'webm': 'video/webm', 'mov': 'video/quicktime'};

/// Everything the screens need to know about one scene's picture, read from the open project.
class SceneArtView {
  SceneArtView({required this.scene, required this.kind, required this.ext, required this.notes, required this.canUndo, required this.outdated, required this.previewUrl, required this.previewOld, required this.assetUrl, required this.clip});

  final Json scene;
  /// upload, folder, generated, drawn or none.
  final String kind;
  final String? ext;
  final List<Json> notes;
  final bool canUndo, outdated, previewOld;
  final String? previewUrl;
  final String assetUrl;
  /// The clip instructions when this scene wants a video clip.
  final Json? clip;

  String get id => '${scene['id']}';
  String get idea => '${(scene['visual'] as Json)['prompt']}';
  bool get mine => kind == 'upload' || kind == 'folder';
  bool get isVideoFile => ext != null && const {'mp4', 'webm', 'mov'}.contains(ext);
  bool get needsClip => clip != null && kind == 'none';
  List<Json> get openNotes => notes.where((n) => n['done'] != true).toList();

  static SceneArtView of(AppState s, Json scene) {
    final p = s.project!;
    final id = '${scene['id']}';
    final asset = (p['assets'] as Json?)?[id] as Json?;
    final art = ((p['pictures'] as Json?)?['scenes'] as Json?)?[id] as Json?;
    final source = asset?['source'] as String?;
    final hasPreview = ((p['frames'] as List?) ?? const []).contains(id);
    final clip = (p['videoGuides'] as Json?)?[id] as Json?;
    // A frame of the last video proves a drawing only when the scene isn't still waiting for a clip.
    final kind = art?['kind'] as String? ?? (source == 'graphic' ? 'drawn' : source ?? (hasPreview && clip == null ? 'drawn' : 'none'));
    return SceneArtView(
      scene: scene,
      kind: kind,
      ext: asset?['ext'] as String?,
      notes: ((art?['notes'] as List?) ?? const []).cast<Json>(),
      canUndo: art?['canUndo'] == true,
      outdated: art?['outdated'] == true,
      previewUrl: hasPreview ? s.api!.frameUrl(s.slug!, id, s.mediaVersion) : null,
      previewOld: art?['previewOld'] == true,
      assetUrl: s.api!.assetUrl(s.slug!, id, s.mediaVersion),
      clip: clip,
    );
  }
}

/// Choose a file for a scene. It is kept as the user's own and never drawn over unless they ask.
Future<void> uploadScenePicture(BuildContext context, String scene) async {
  final s = Scope.read(context);
  final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: _mime.keys.toList());
  if (f == null) return;
  final mime = _mime[(f.extension ?? '').toLowerCase()];
  if (mime == null) return;
  try {
    await s.api!.uploadAsset(s.slug!, scene, await f.readAsBytes(), mime);
    s.mediaVersion++;
    await s.reload();
    if (context.mounted) toast(context, 'Your file is now on scene $scene');
  } on ApiException catch (e) {
    if (context.mounted) toast(context, e.message, error: true);
  }
}

/// The picture itself, or an honest placeholder saying what is missing.
class ScenePicture extends StatelessWidget {
  const ScenePicture({super.key, required this.view, this.fit = BoxFit.cover});
  final SceneArtView view;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    Widget note(IconData icon, String head, String body, Color color) => Container(
          decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [const Color(0xFF0A1626), const Color(0xFF0E5B66).withValues(alpha: .85)])),
          padding: const EdgeInsets.all(10),
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Icon(icon, color: color, size: 28),
              const SizedBox(height: 6),
              Text(head, textAlign: TextAlign.center, style: t.textTheme.labelMedium?.copyWith(color: color, fontWeight: FontWeight.w700)),
              const SizedBox(height: 4),
              Flexible(child: Text(body, maxLines: 5, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: t.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic, color: const Color(0xFFBFEEE8)))),
            ]),
          ),
        );
    Widget fallback() => view.needsClip
        ? note(Icons.videocam_outlined, 'Needs a ${view.clip?['durationSeconds'] ?? 4}s clip', '${view.clip?['prompt'] ?? view.idea}', const Color(0xFFFFD166))
        : view.kind == 'drawn'
            ? note(Icons.auto_awesome, 'Drawn', 'You can see it once the voice is made.', Palette.seafoam)
            : (Scope.of(context).project?['pictures'] as Json?)?['film'] == true
                ? note(Icons.movie_outlined, 'Part of the film', view.idea, Palette.seafoam)
                : note(Icons.image_outlined, 'Not drawn yet', view.idea, const Color(0xFFFFD166));
    Widget net(String url) => Image.network(url, fit: fit, errorBuilder: (_, _, _) => fallback());
    if (view.kind != 'none' && view.kind != 'drawn') {
      if (view.isVideoFile) return note(Icons.play_circle_outline, 'Your clip', 'Open it to watch', Palette.seafoam);
      return net(view.assetUrl);
    }
    // Without a drawing, an old video frame only shows a stand-in, so say what is missing instead.
    // A scene of a continuous film is shown by a frame of the film itself.
    final film = (Scope.of(context).project?['pictures'] as Json?)?['film'] == true;
    return (view.kind == 'drawn' || film) && view.previewUrl != null ? net(view.previewUrl!) : fallback();
  }
}

class _Badge extends StatelessWidget {
  const _Badge(this.text, this.icon, this.color);
  final String text;
  final IconData icon;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .76), borderRadius: BorderRadius.circular(99)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 12, color: color),
          const SizedBox(width: 4),
          Text(text, style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
        ]),
      );
}

List<Widget> _badges(SceneArtView v) => [
      if (v.mine) const _Badge('Yours', Icons.push_pin, Palette.ok),
      if (v.kind == 'drawn') const _Badge('Drawn', Icons.auto_awesome, Palette.seafoam),
      if (v.kind == 'generated') const _Badge('Made for you', Icons.auto_awesome, Palette.seafoam),
      if (v.outdated) const _Badge('Out of date', Icons.update, Palette.warn),
      if (v.openNotes.isNotEmpty) _Badge('${v.openNotes.length}', Icons.comment_outlined, Palette.warn),
    ];

/// One scene in the grid. Tapping it opens the studio for that scene.
class SceneTile extends StatelessWidget {
  const SceneTile({super.key, required this.view, required this.number});
  final SceneArtView view;
  final int number;

  void _open(BuildContext context) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SceneStudio(sceneId: view.id)));

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final border = view.outdated || view.needsClip ? Palette.warn : view.mine ? Palette.ok.withValues(alpha: .6) : Palette.seafoam.withValues(alpha: .28);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Semantics(
        button: true,
        label: 'Open scene $number',
        child: Container(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: border)),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(13),
            child: AspectRatio(
              aspectRatio: 9 / 14,
              child: Stack(fit: StackFit.expand, children: [
                ScenePicture(view: view),
                Positioned(right: 8, top: 8, child: Column(crossAxisAlignment: CrossAxisAlignment.end, spacing: 4, children: _badges(view))),
                Positioned(left: 8, bottom: 8, child: _Badge('Scene $number', Icons.movie_outlined, Colors.white)),
                Positioned.fill(child: Material(type: MaterialType.transparency, child: InkWell(onTap: () => _open(context)))),
              ]),
            ),
          ),
        ),
      ),
      const SizedBox(height: 6),
      Text('${view.scene['narration'] ?? ''}', maxLines: 2, overflow: TextOverflow.ellipsis, style: t.textTheme.bodySmall),
      const SizedBox(height: 6),
      SizedBox(width: double.infinity, child: FilledButton.tonal(onPressed: () => _open(context), child: const Text('Change'))),
      if (view.needsClip) SizedBox(width: double.infinity, child: OutlinedButton(onPressed: () => uploadScenePicture(context, view.id), child: const Text('Upload clip'))),
    ]);
  }
}

/// One scene at full size: see it, say what should change, redraw or replace it, and copy the full instructions.
class SceneStudio extends StatefulWidget {
  const SceneStudio({super.key, required this.sceneId});
  final String sceneId;
  @override
  State<SceneStudio> createState() => _SceneStudioState();
}

class _SceneStudioState extends State<SceneStudio> {
  late String id = widget.sceneId;
  final comment = TextEditingController();
  final idea = TextEditingController();
  String ideaSaved = '';
  Json? instructions;
  String? instructionsFor, instructionsError;
  bool saving = false;

  @override
  void dispose() {
    comment.dispose();
    idea.dispose();
    super.dispose();
  }

  List<Json> get scenes => ((Scope.read(context).project?['script'] as Json?)?['scenes'] as List?)?.cast<Json>() ?? const [];

  /// Run a change, then show the project as it now is.
  Future<bool> _change(Future<void> Function(AppState s) action, {bool media = false}) async {
    final s = Scope.read(context);
    setState(() => saving = true);
    try {
      await action(s);
      if (media) s.mediaVersion++;
      await s.reload();
      return true;
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
      return false;
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  /// Keep whatever is typed in the box as a comment, so it is never lost.
  Future<bool> _addComment() async {
    final text = comment.text.trim();
    if (text.isEmpty) return true;
    final ok = await _change((s) => s.api!.addPictureNote(s.slug!, id, text));
    if (ok) comment.clear();
    return ok;
  }

  Future<void> _redraw(SceneArtView v, {bool fresh = false}) async {
    if (v.mine) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Draw over your file?'),
          content: const Text('A new picture will be shown instead of yours. "Undo last change" brings your file back.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep mine')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Draw it')),
          ],
        ),
      );
      if (ok != true) return;
    }
    if (!mounted || !await _addComment() || !mounted) return;
    final s = Scope.read(context);
    try {
      await s.redraw(id, fresh: fresh);
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.status == 402 && e.data?['estimate'] != null) {
        final ok = await showSheet<bool>(context, (_) => EstimateSheet(estimate: e.data!['estimate'] as Json));
        if (ok == true) {
          try {
            await s.redraw(id, fresh: fresh, confirm: true);
          } on ApiException catch (e2) {
            if (mounted) toast(context, e2.message, error: true);
          }
        }
      } else {
        toast(context, e.message, error: true);
      }
    }
  }

  Future<void> _saveIdea() async {
    final text = idea.text.trim();
    if (text.isEmpty) return;
    final ok = await _change((s) async {
      await s.flushEdits();
      final script = jsonDecode(jsonEncode(s.project!['script'])) as Json;
      final sc = (script['scenes'] as List).cast<Json>().firstWhere((x) => x['id'] == id);
      (sc['visual'] as Json)['prompt'] = text;
      await s.api!.saveScript(s.slug!, script, 'picture idea for scene $id');
    });
    if (ok && mounted) toast(context, 'Picture idea saved. Redraw the scene to see it.');
  }

  void _loadInstructions(String key) {
    if (instructionsFor == key) return;
    instructionsFor = key;
    final s = Scope.read(context);
    final asked = id;
    s.api!.picturePrompts(s.slug!, id).then((r) {
      if (mounted && asked == id) setState(() { instructions = r; instructionsError = null; });
    }).catchError((Object e) {
      if (mounted && asked == id) setState(() => instructionsError = e is ApiException ? e.message : '$e');
    });
  }

  void _go(String next) => setState(() {
        id = next;
        instructions = null;
        instructionsFor = null;
        ideaSaved = '';
        comment.clear();
      });

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    final all = scenes;
    final index = all.indexWhere((x) => x['id'] == id);
    if (p == null || index < 0) return Scaffold(appBar: AppBar(), body: const Center(child: Text('This scene is no longer in the script.')));
    final v = SceneArtView.of(s, all[index]);
    if (v.idea != ideaSaved) {
      ideaSaved = v.idea;
      idea.text = v.idea;
    }
    _loadInstructions('$id|${v.idea}|${v.kind}|${v.openNotes.map((n) => n['id']).join(',')}|${s.mediaVersion}');

    return Scaffold(
      appBar: AppBar(
        title: Text('Scene ${index + 1} of ${all.length}'),
        actions: [
          IconButton(tooltip: 'Previous scene', icon: const Icon(Icons.chevron_left), onPressed: index > 0 ? () => _go('${all[index - 1]['id']}') : null),
          IconButton(tooltip: 'Next scene', icon: const Icon(Icons.chevron_right), onPressed: index < all.length - 1 ? () => _go('${all[index + 1]['id']}') : null),
        ],
      ),
      body: LayoutBuilder(builder: (context, box) {
        final wide = box.maxWidth > 900;
        final picture = _picture(context, v);
        final controls = _controls(context, s, v);
        if (!wide) {
          return ListView(padding: const EdgeInsets.all(14), children: [
            Center(child: SizedBox(height: (box.maxHeight * .55).clamp(260, 620), child: picture)),
            const SizedBox(height: 14),
            ...controls,
          ]);
        }
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(padding: const EdgeInsets.all(20), child: SizedBox(width: (box.maxHeight - 40) * 9 / 16, child: Center(child: picture))),
          Expanded(child: ListView(padding: const EdgeInsets.fromLTRB(4, 20, 20, 40), children: [
            Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: controls)),
          ])),
        ]);
      }),
    );
  }

  Widget _picture(BuildContext context, SceneArtView v) {
    return AspectRatio(
      aspectRatio: 9 / 16,
      child: ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: Stack(fit: StackFit.expand, children: [
          ScenePicture(view: v, fit: BoxFit.contain),
          Positioned(right: 8, top: 8, child: Column(crossAxisAlignment: CrossAxisAlignment.end, spacing: 4, children: _badges(v))),
          if (v.mine && v.isVideoFile)
            Positioned(
              bottom: 12,
              left: 12,
              right: 12,
              child: FilledButton.icon(
                onPressed: () async {
                  await showDialog<void>(context: context, builder: (_) => MediaDialog(title: 'Your clip', child: ClipPlayer(url: v.assetUrl, autoPlay: true)));
                },
                icon: const Icon(Icons.play_arrow),
                label: const Text('Watch clip'),
              ),
            )
          else if (v.kind != 'none')
            Positioned.fill(
              child: Material(
                type: MaterialType.transparency,
                child: InkWell(
                  onTap: () => showDialog<void>(
                    context: context,
                    builder: (c) => Dialog.fullscreen(
                      child: Stack(children: [
                        Positioned.fill(child: InteractiveViewer(maxScale: 6, child: ScenePicture(view: v, fit: BoxFit.contain))),
                        Positioned(right: 12, top: 12, child: IconButton.filledTonal(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.pop(c))),
                      ]),
                    ),
                  ),
                ),
              ),
            ),
        ]),
      ),
    );
  }

  List<Widget> _controls(BuildContext context, AppState s, SceneArtView v) {
    final t = Theme.of(context);
    final muted = t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant, height: 1.45);
    final pictures = s.project?['pictures'] as Json?;
    final engine = '${pictures?['engine'] ?? ''}';
    final film = pictures?['film'] == true;
    final imageAI = pictures?['imageAI'] == true;
    final canDraw = !film && v.clip == null && (engine != 'images' || imageAI);
    final busy = s.busy || saving;
    final job = s.job;
    final drawing = s.busy && job?['stage'] == 'redraw';
    final open = v.openNotes.length;
    final made = v.kind == 'drawn' || v.kind == 'generated';
    final redrawLabel = v.kind == 'none'
        ? 'Draw this scene'
        : v.mine
            ? 'Draw it instead'
            : open > 0 || comment.text.trim().isNotEmpty
                ? 'Redraw with ${comment.text.trim().isNotEmpty ? open + 1 : open} comment${open + (comment.text.trim().isNotEmpty ? 1 : 0) == 1 ? '' : 's'}'
                : 'Redraw';
    final String? why = film
        ? 'This look is one continuous film, so a single scene cannot be drawn again. Choose another look to work scene by scene, or use your own file here.'
        : v.clip != null
            ? 'This scene wants a video clip, which the app cannot make. Copy the instructions below, make the clip, and upload it.'
            : v.mine
                ? 'This is your own file, and the app cannot edit it. Write what should change, copy the edit instructions, attach this file in your picture tool, then upload the result.'
                : engine == 'images' && !imageAI
                    ? 'No picture maker is connected. Write what should change, copy the instructions below into any picture tool, and upload what it makes.'
                    : null;

    return [
      Text('“${v.scene['narration'] ?? ''}”', style: t.textTheme.titleMedium?.copyWith(height: 1.4)),
      const SizedBox(height: 12),
      if (drawing) ...[
        const LinearProgressIndicator(),
        const SizedBox(height: 6),
        Text(((job?['log'] as List?)?.isNotEmpty ?? false) ? '${(job!['log'] as List).last}' : 'Drawing…', style: muted, maxLines: 2, overflow: TextOverflow.ellipsis),
        const SizedBox(height: 12),
      ] else if (job?['state'] == 'error' && job?['stage'] == 'redraw') ...[
        Text('${job?['error'] ?? 'The picture could not be drawn.'}', style: muted?.copyWith(color: t.colorScheme.error)),
        const SizedBox(height: 12),
      ],
      if (v.outdated) ...[
        Text('This scene changed after its picture was made. Redraw it, or replace your file, to match.', style: muted?.copyWith(color: Palette.warn)),
        const SizedBox(height: 12),
      ],
      Section(
        title: 'What should change?',
        help: 'Each comment is applied the next time this scene is drawn.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final n in v.notes)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Checkbox(
                value: n['done'] == true,
                semanticLabel: 'Done',
                onChanged: busy ? null : (x) => _change((s) => s.api!.setPictureNote(s.slug!, id, '${n['id']}', x == true)),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text('${n['text']}', style: n['done'] == true ? muted?.copyWith(decoration: TextDecoration.lineThrough) : t.textTheme.bodyMedium),
                ),
              ),
              IconButton(tooltip: 'Delete comment', icon: const Icon(Icons.close, size: 18), onPressed: busy ? null : () => _change((s) => s.api!.deletePictureNote(s.slug!, id, '${n['id']}'))),
            ]),
          TextField(
            controller: comment,
            minLines: 2,
            maxLines: 4,
            maxLength: 600,
            onChanged: (_) => setState(() {}),
            decoration: const InputDecoration(hintText: 'For example: make the background warmer and the label bigger', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 6),
          if (why != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(why, style: muted)),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (canDraw) FilledButton.icon(onPressed: busy ? null : () => _redraw(v), icon: const Icon(Icons.auto_awesome, size: 16), label: Text(redrawLabel)),
            if (canDraw && made) OutlinedButton(onPressed: busy ? null : () => _redraw(v, fresh: true), child: const Text('Start over')),
            OutlinedButton(onPressed: busy || comment.text.trim().isEmpty ? null : _addComment, child: const Text('Save comment')),
            if (v.mine && instructions?['edit'] != null)
              FilledButton.tonalIcon(onPressed: () => copyText(context, '${instructions!['edit']}', 'Edit instructions copied'), icon: const Icon(Icons.copy, size: 16), label: const Text('Copy edit instructions')),
          ]),
          const Divider(height: 24),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton.icon(
              onPressed: busy ? null : () => uploadScenePicture(context, id),
              icon: const Icon(Icons.upload_outlined, size: 16),
              label: Text(v.clip != null && !v.mine ? 'Upload clip' : v.kind == 'none' ? 'Upload my own' : 'Replace with my file'),
            ),
            if (v.canUndo)
              TextButton.icon(onPressed: busy ? null : () => _change((s) => s.api!.undoPicture(s.slug!, id), media: true), icon: const Icon(Icons.undo, size: 16), label: const Text('Undo last change')),
            if (v.mine)
              TextButton.icon(onPressed: busy ? null : () => _change((s) => s.api!.removeAsset(s.slug!, id), media: true), icon: const Icon(Icons.delete_outline, size: 16), label: const Text('Remove my file')),
          ]),
        ]),
      ),
      const SizedBox(height: 14),
      if (s.proMode) ..._advanced(context, v, busy)
      else ExpansionTile(
        tilePadding: EdgeInsets.zero,
        shape: const Border(),
        title: const Text('Advanced'),
        subtitle: const Text('Full instructions and picture idea'),
        children: _advanced(context, v, busy),
      ),
    ];
  }

  List<Widget> _advanced(BuildContext context, SceneArtView v, bool busy) => [
      _instructionsSection(context, v),
      const SizedBox(height: 14),
      Section(
        title: 'Picture idea',
        help: 'The short description this scene is drawn from. Change it when you want something different altogether.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          TextField(controller: idea, minLines: 2, maxLines: 6, onChanged: (_) => setState(() {}), decoration: const InputDecoration(border: OutlineInputBorder())),
          const SizedBox(height: 8),
          FilledButton.tonal(onPressed: busy || idea.text.trim() == v.idea.trim() || idea.text.trim().isEmpty ? null : _saveIdea, child: const Text('Save idea')),
        ]),
      ),
      ];

  Widget _instructionsSection(BuildContext context, SceneArtView v) {
    final t = Theme.of(context);
    final muted = t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant, height: 1.45);
    final full = instructions?['picture'] as String?;
    final drawing = instructions?['drawing'] as String?;
    final sheet = (Scope.of(context).project?['imageGuides'] as Json?)?['castSheetPrompt'] as String?;
    Widget box(String text) => Container(
          width: double.infinity,
          height: 220,
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: t.colorScheme.surfaceContainerHighest.withValues(alpha: .45), borderRadius: BorderRadius.circular(10), border: Border.all(color: t.colorScheme.outlineVariant)),
          child: SingleChildScrollView(child: SelectableText(text, style: const TextStyle(fontSize: 12, height: 1.45))),
        );
    return Section(
      title: 'Full instructions',
      help: 'Everything a picture tool needs for this scene: the look, the whole story, what comes before and after, who is in it, and your comments.',
      child: instructionsError != null
          ? Text(instructionsError!, style: muted?.copyWith(color: t.colorScheme.error))
          : full == null
              ? const LinearProgressIndicator()
              : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  box(full),
                  const SizedBox(height: 8),
                  Wrap(spacing: 8, runSpacing: 8, children: [
                    FilledButton.icon(onPressed: () => copyText(context, full, 'Full instructions copied'), icon: const Icon(Icons.copy, size: 16), label: const Text('Copy full instructions')),
                    if (sheet != null && sheet.isNotEmpty)
                      OutlinedButton.icon(onPressed: () => copyText(context, sheet, 'Reference sheet instructions copied'), icon: const Icon(Icons.palette_outlined, size: 16), label: const Text('Copy reference sheet')),
                  ]),
                  const SizedBox(height: 6),
                  Text('${instructions?['tip'] ?? ''}', style: muted),
                  if (drawing != null)
                    ExpansionTile(
                      tilePadding: EdgeInsets.zero,
                      shape: const Border(),
                      title: const Text('Exactly what the drawing AI is told'),
                      children: [
                        box(drawing),
                        const SizedBox(height: 8),
                        Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(onPressed: () => copyText(context, drawing, 'Drawing instructions copied'), icon: const Icon(Icons.copy, size: 16), label: const Text('Copy'))),
                      ],
                    ),
                ]),
    );
  }
}
