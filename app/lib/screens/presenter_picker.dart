import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_svg/flutter_svg.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';

const _imageMime = {'png': 'image/png', 'webp': 'image/webp', 'jpg': 'image/jpeg', 'jpeg': 'image/jpeg'};

/// One presenter as a picture: built-in characters are SVG, uploaded ones are images.
class PresenterThumb extends StatelessWidget {
  const PresenterThumb({super.key, required this.p, this.height = 120});
  final Json p;
  final double height;
  @override
  Widget build(BuildContext context) {
    final api = Scope.of(context).api!;
    final url = api.presenterPreviewUrl('${p['preview']}');
    final fallback = Icon(Icons.person_outline, size: height * .5, color: Theme.of(context).colorScheme.outline);
    return SizedBox(
      height: height,
      child: p['kind'] == 'character'
          ? SvgPicture.network(url, fit: BoxFit.contain, placeholderBuilder: (_) => Center(child: fallback))
          : Image.network(url, fit: BoxFit.contain, errorBuilder: (_, _, _) => fallback),
    );
  }
}

/// Grid of presenters (plus "None"); [selected] is an id or 'none'.
class PresenterTiles extends StatelessWidget {
  const PresenterTiles({super.key, required this.list, required this.selected, required this.onPick, this.onDelete, this.extra});
  final List<Json> list;
  final String selected;
  final void Function(String id) onPick;
  final void Function(String id)? onDelete;
  /// Optional extra tile (e.g. "Use my default") as [id, label].
  final List<String>? extra;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return LayoutBuilder(builder: (c, box) {
      final cols = box.maxWidth > 700 ? 5 : box.maxWidth > 460 ? 4 : 3;
      final w = (box.maxWidth - (cols - 1) * 10) / cols;
      Widget tile(String id, String label, Widget pic, {String? tip, bool own = false}) {
        final on = selected == id;
        return SizedBox(
          width: w,
          child: Semantics(
            selected: on,
            button: true,
            label: 'Presenter $label',
            child: Material(
              color: on ? t.colorScheme.primaryContainer : t.colorScheme.surfaceContainerHighest.withValues(alpha: .5),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: BorderSide(color: on ? t.colorScheme.primary : Colors.transparent, width: 2)),
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => onPick(id),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(8, 10, 8, 8),
                  child: Column(children: [
                    Stack(children: [
                      Center(child: pic),
                      if (own && onDelete != null) Positioned(right: -6, top: -6, child: IconButton(tooltip: 'Remove $label', visualDensity: VisualDensity.compact, icon: const Icon(Icons.close, size: 18), onPressed: () => onDelete!(id))),
                    ]),
                    const SizedBox(height: 6),
                    Text(label, maxLines: 2, textAlign: TextAlign.center, overflow: TextOverflow.ellipsis, style: t.textTheme.labelMedium?.copyWith(fontWeight: on ? FontWeight.w700 : FontWeight.w500)),
                    if (tip != null) Text(tip, maxLines: 1, overflow: TextOverflow.ellipsis, style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.outline)),
                  ]),
                ),
              ),
            ),
          ),
        );
      }

      return Wrap(spacing: 10, runSpacing: 10, children: [
        if (extra != null) tile(extra![0], extra![1], SizedBox(height: 120, child: Icon(Icons.settings_suggest_outlined, size: 48, color: t.colorScheme.outline))),
        tile('none', 'No presenter', SizedBox(height: 120, child: Icon(Icons.hide_source, size: 48, color: t.colorScheme.outline)), tip: 'diagrams only'),
        for (final p in list) tile('${p['id']}', '${p['label']}'.split(' — ').first, PresenterThumb(p: p), tip: p['kind'] == 'image' ? 'your image' : '${p['label']}'.split(' — ').skip(1).join(), own: p['kind'] == 'image'),
      ]);
    });
  }
}

/// Settings: the default presenter for new videos.
class PresenterSettingsCard extends StatefulWidget {
  const PresenterSettingsCard({super.key, required this.view, required this.onSaved});
  /// `presenters` block of GET /settings: {default, list}.
  final Json view;
  final void Function(Json settings) onSaved;
  @override
  State<PresenterSettingsCard> createState() => _PresenterSettingsCardState();
}

class _PresenterSettingsCardState extends State<PresenterSettingsCard> {
  late Json d = Json.from(widget.view['default'] as Json);
  late List<Json> list = (widget.view['list'] as List).cast<Json>();
  bool busy = false;

  Future<void> _save() async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      final r = await s.api!.saveSettings({'presenter': {'id': d['id'], 'side': d['side'], 'frequency': d['frequency'], 'vary': d['vary'], 'prop': d['prop']}});
      widget.onSaved(r);
      if (mounted) toast(context, d['id'] == 'none' ? 'No presenter by default' : 'Default presenter saved');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _upload() async {
    final s = Scope.read(context);
    final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: _imageMime.keys.toList());
    if (f == null || !mounted) return;
    final mime = _imageMime[(f.extension ?? '').toLowerCase()];
    if (mime == null) return;
    final name = TextEditingController(text: (f.name.split('.').first).toLowerCase().replaceAll(RegExp(r'[^a-z0-9-]+'), '-').replaceAll(RegExp(r'^-+|-+$'), ''));
    final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
      title: const Text('Name this presenter'),
      content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextField(controller: name, autofocus: true, decoration: const InputDecoration(labelText: 'Name', helperText: 'lowercase letters, digits and dashes')),
        const SizedBox(height: 12),
        const Text('Use only an image you have the rights to: your own photo or art, or a character you created. A full-body cut-out PNG with a transparent background looks best.'),
      ]),
      actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Add'))],
    ));
    if (ok != true) return;
    try {
      final r = await s.api!.uploadPresenter(name.text.trim(), await f.readAsBytes(), mime);
      setState(() { list = (r['list'] as List).cast<Json>(); d['id'] = name.text.trim(); });
      if (mounted) toast(context, 'Added — save to make it the default');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _delete(String id) async {
    try {
      final r = await Scope.read(context).api!.deletePresenter(id);
      setState(() { list = (r['list'] as List).cast<Json>(); if (d['id'] == id) d['id'] = 'none'; });
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final on = d['id'] != 'none';
    return Section(
      title: 'Presenter',
      help: 'A host character who stands beside the diagrams at the moments that talk to the viewer, acts the lines (mouth, eyes, gestures) and sometimes becomes the diagram. Built-in characters are original designs.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        PresenterTiles(list: list, selected: '${d['id']}', onPick: (id) => setState(() => d['id'] = id), onDelete: _delete),
        const SizedBox(height: 8),
        TextButton.icon(onPressed: _upload, icon: const Icon(Icons.upload), label: const Text('Add your own image')),
        if (on) ...[
          const SizedBox(height: 6),
          Text('Side', style: t.textTheme.labelLarge),
          const SizedBox(height: 4),
          SegmentedButton<String>(
            segments: const [ButtonSegment(value: 'auto', label: Text('Varies')), ButtonSegment(value: 'left', label: Text('Left')), ButtonSegment(value: 'right', label: Text('Right'))],
            selected: {'${d['side'] ?? 'auto'}'},
            onSelectionChanged: (v) => setState(() => d['side'] = v.first),
          ),
          const SizedBox(height: 10),
          Text('How often on screen', style: t.textTheme.labelLarge),
          const SizedBox(height: 4),
          SegmentedButton<String>(
            segments: const [ButtonSegment(value: 'rare', label: Text('Rarely')), ButtonSegment(value: 'normal', label: Text('About a quarter')), ButtonSegment(value: 'often', label: Text('Often'))],
            selected: {'${d['frequency'] ?? 'normal'}'},
            onSelectionChanged: (v) => setState(() => d['frequency'] = v.first),
          ),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Vary the look per video'),
            subtitle: const Text('Outfit colour, prop and spotlight change with each video; the character stays the same.'),
            value: d['vary'] != false,
            onChanged: (v) => setState(() => d['vary'] = v),
          ),
        ],
        Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: busy ? null : _save, child: const Text('Save presenter'))),
      ]),
    );
  }
}

/// Project: pick this video's presenter and see where it appears and how it acts.
class PresenterSheet extends StatefulWidget {
  const PresenterSheet({super.key});
  @override
  State<PresenterSheet> createState() => _PresenterSheetState();
}

class _PresenterSheetState extends State<PresenterSheet> {
  List<Json>? list;
  late String sel;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    final p = Scope.read(context).project!;
    final cur = p['presenter'] as Json?;
    sel = p['presenterOff'] == true ? 'none' : (cur != null && cur['fromProject'] == true ? '${cur['id']}' : 'default');
    Scope.read(context).api!.presenters().then((r) { if (mounted) setState(() => list = (r['list'] as List).cast<Json>()); });
  }

  Future<void> _save() async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      await s.api!.setProjectPresenter(s.slug!, sel == 'none' || sel == 'default' ? sel : {'id': sel});
      await s.reload();
      if (mounted) { Navigator.pop(context); toast(context, 'Presenter saved · rebuild to see it in the video'); }
    } on ApiException catch (e) {
      if (mounted) { setState(() => busy = false); toast(context, e.message, error: true); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cur = Scope.of(context).project?['presenter'] as Json?;
    final scenes = ((cur?['scenes'] as List?) ?? const []).cast<Json>();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: list == null ? const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())) : SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Presenter', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('Only this video. Changing it redraws the scenes the host appears in.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          const SizedBox(height: 12),
          PresenterTiles(list: list!, selected: sel, extra: const ['default', 'My default'], onPick: (id) => setState(() => sel = id)),
          if (cur != null && scenes.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text('${'${cur['label']}'.split(' — ').first} appears in ${scenes.length} scenes · ${cur['side']} side · holding a ${cur['prop']}', style: t.textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final b in scenes) Chip(visualDensity: VisualDensity.compact, label: Text('${b['id']} · ${b['pose']} · ${b['mood'] ?? 'neutral'}${b['gesture'] != null && b['gesture'] != 'none' ? ' · ${b['gesture']}' : ''}')),
            ]),
          ],
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))),
            const SizedBox(width: 10),
            Expanded(child: FilledButton(onPressed: busy ? null : _save, child: const Text('Save'))),
          ]),
        ]),
      ),
    );
  }
}

class PresenterChip extends StatelessWidget {
  const PresenterChip({super.key});
  @override
  Widget build(BuildContext context) {
    final p = Scope.of(context).project;
    if (p == null) return const SizedBox.shrink();
    final cur = p['presenter'] as Json?;
    return ActionChip(
      avatar: const Icon(Icons.record_voice_over_outlined, size: 18),
      label: Text(cur == null ? 'No presenter' : 'Presenter: ${'${cur['label']}'.split(' — ').first}'),
      onPressed: Scope.of(context).busy ? null : () => showSheet(context, (_) => const PresenterSheet()),
    );
  }
}

/// This video's art direction (from its script): concept, palette and type, with a re-pick.
class DirectionCard extends StatefulWidget {
  const DirectionCard({super.key});
  @override
  State<DirectionCard> createState() => _DirectionCardState();
}

class _DirectionCardState extends State<DirectionCard> {
  bool busy = false;

  Future<void> _repick(String? mode) async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      await s.api!.direct(s.slug!, mode: mode);
      await s.reload();
      if (mounted) toast(context, 'New art direction · rebuild to redraw the scenes');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Color _hex(String h) => Color(int.parse('ff${h.replaceAll('#', '')}', radix: 16));

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final p = Scope.of(context).project;
    final d = p?['direction'] as Json?;
    final art = p?['artStyle'] as Json?;
    if (art?['graphics'] != 'code') return const SizedBox.shrink();
    final pal = (d?['palette'] as Json?) ?? {};
    final fonts = (d?['fonts'] as Json?) ?? {};
    return Section(
      title: 'Art direction',
      help: d == null ? 'Picked from your script when the pictures are first drawn: palette, light or dark, fonts and backdrop.' : '${d['concept']}',
      trailing: d == null ? null : Pill('${d['mode']}', color: t.colorScheme.outline),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (d != null) ...[
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final k in const ['ground', 'ink', 'accent', 'accent2', 'dim', 'grid'])
              if (pal[k] != null) Tooltip(message: '$k ${pal[k]}', child: Container(width: 36, height: 36, decoration: BoxDecoration(color: _hex('${pal[k]}'), borderRadius: BorderRadius.circular(8), border: Border.all(color: t.colorScheme.outlineVariant)))),
          ]),
          const SizedBox(height: 8),
          Text('Captions ${fonts['caption']} · values ${fonts['value']} · labels ${fonts['label']} · backdrop ${d['motif']}', style: t.textTheme.bodySmall),
          const SizedBox(height: 8),
        ],
        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton.tonalIcon(onPressed: busy ? null : () => _repick(null), icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.auto_awesome), label: Text(d == null ? 'Pick now' : 'New look')),
          OutlinedButton(onPressed: busy ? null : () => _repick('light'), child: const Text('Light')),
          OutlinedButton(onPressed: busy ? null : () => _repick('dark'), child: const Text('Dark')),
        ]),
      ]),
    );
  }
}
