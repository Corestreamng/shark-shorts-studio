import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/video_opener.dart';
import 'steps/video_step.dart';

List<Json> artStylesFor(Json? catalog, String format) =>
    ((catalog?['artStyles'] as List?) ?? []).cast<Json>().where((s) => ((s['formats'] as List?) ?? []).contains(format)).toList();

Color _hex(String h) => Color(int.parse('ff${h.replaceAll('#', '')}', radix: 16));

bool _isCodeStyle(Json s) => (s['catalog'] as Json?)?['engine'] == 'code' || s['graphics'] == 'code';

/// A style wrapped from the 132 doorlessai/explainer-video styles. Those are the main catalog;
/// older or one-off looks live in the "Others" section below it.
bool _isSampleStyle(Json s) {
  if ('${s['explainerExample'] ?? ''}'.isNotEmpty) return true;
  final source = (s['catalog'] as Json?)?['source'] as Json?;
  return '${source?['inspiredBy'] ?? ''}'.toLowerCase().contains('doorlessai/explainer-video');
}

/// The 5-second moving sample that ships in the app for a sample style.
String? sampleStyleClip(Json s) => _isSampleStyle(s) ? 'assets/previews/${s['id']}.mp4' : null;
bool isSampleStyle(Json s) => _isSampleStyle(s);
String? _bundledClip(Json s) => sampleStyleClip(s);

/// Organized catalog browser for art styles: categories, search, offline poster thumbnails, and one-at-a-time loop previews.
class ArtStylePicker extends StatefulWidget {
  const ArtStylePicker({super.key, required this.catalog, required this.format, required this.selected, required this.onPick, this.recommended, this.onCatalogRefresh});
  final Json catalog;
  final String format;
  final String? selected, recommended;
  final ValueChanged<String> onPick;
  final VoidCallback? onCatalogRefresh;

  @override
  State<ArtStylePicker> createState() => _ArtStylePickerState();
}

class _ArtStylePickerState extends State<ArtStylePicker> {
  String? categoryId;
  bool codeOnly = false;
  String? playingId;
  final searchCtrl = TextEditingController();
  final gridCtrl = ScrollController();
  Timer? _prevPoll;
  Json? _prevJob;

  @override
  void initState() {
    super.initState();
    final pj = widget.catalog['previewJob'] as Json?;
    if (pj?['state'] == 'running') {
      _prevJob = pj;
      _startPreviewPolling();
    }
  }

  @override
  void dispose() {
    _prevPoll?.cancel();
    searchCtrl.dispose();
    gridCtrl.dispose();
    super.dispose();
  }

  Future<void> _generateAllPreviews(Api api) async {
    try {
      final j = await api.installResource('style-previews', params: {'mode': 'local'});
      if (!mounted) return;
      setState(() => _prevJob = j);
      _startPreviewPolling();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  void _startPreviewPolling() {
    if (_prevPoll?.isActive == true) return;
    _prevPoll = Timer.periodic(const Duration(milliseconds: 1400), (_) async {
      final api = Scope.maybeOf(context)?.api;
      if (api == null || !mounted) return;
      try {
        final r = await api.resources();
        if (!mounted) return;
        final j = r['job'] as Json?;
        setState(() => _prevJob = j);
        if (j == null || j['state'] != 'running') {
          _prevPoll?.cancel();
          PaintingBinding.instance.imageCache.clear();
          widget.onCatalogRefresh?.call();
          if (j?['state'] == 'error') {
            toast(context, '${j?['error'] ?? 'Preview generation failed'}', error: true);
          } else {
            toast(context, 'All style previews & screenshots generated');
          }
        }
      } on ApiException { /* ignore transient */ }
    });
  }

  void _resetGridScroll() {
    if (gridCtrl.hasClients) gridCtrl.jumpTo(0);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final all = artStylesFor(widget.catalog, widget.format);
    if (all.isEmpty) return Text('This format uses its own look.', style: t.textTheme.bodySmall);

    final cats = ((widget.catalog['styleCategories'] as List?) ?? const []).cast<Json>();
    final usedCatIds = {for (final s in all) ((s['catalog'] as Json?)?['category'] as String?)}.whereType<String>().toSet();
    final visibleCats = [for (final c in cats) if (usedCatIds.contains(c['id'])) c];
    final hasCode = all.any(_isCodeStyle), hasImg = all.any((s) => !_isCodeStyle(s));
    final q = searchCtrl.text.trim().toLowerCase();

    bool matches(Json s) {
      final cat = (s['catalog'] as Json?)?['category'];
      if (categoryId != null && cat != categoryId) return false;
      if (codeOnly && !_isCodeStyle(s)) return false;
      if (q.isNotEmpty) {
        final tags = (((s['catalog'] as Json?)?['tags'] as List?) ?? const []).join(' ');
        final hay = '${s['label']} ${s['blurb']} ${s['id']} $tags'.toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }

    final samples = all.where(_isSampleStyle).toList();
    final others = all.where((s) => !_isSampleStyle(s)).toList();
    final grouped = samples.isNotEmpty;
    final styles = (grouped ? samples : all).where(matches).toList();
    final otherStyles = grouped ? others.where(matches).toList() : const <Json>[];

    final sel = all.where((s) => s['id'] == widget.selected).firstOrNull;
    final playing = playingId == null ? null : all.where((s) => s['id'] == playingId).firstOrNull;
    final api = Scope.maybeOf(context)?.api;
    final previewsInstalled = (widget.catalog['previews'] as Json?)?['installed'] == true;
    final showFilters = visibleCats.length > 1 || all.length > 5;
    bool canPlay(Json s) => _isSampleStyle(s) || s['hasPreview'] == true || previewsInstalled;
    String? clipUrl(Json s) => api != null && (s['hasPreview'] == true || previewsInstalled) ? api.stylePreviewUrl('${s['id']}') : null;

    Widget gridFor(List<Json> list) => LayoutBuilder(builder: (c, box) {
      final cols = box.maxWidth > 700 ? 4 : box.maxWidth > 420 ? 3 : 2;
      const spacing = 10.0;
      final w = (box.maxWidth - (cols - 1) * spacing) / cols;
      final tileH = w + 42.0;
      final rows = (list.length / cols).ceil();
      final fullH = rows * tileH + (rows - 1) * spacing;
      final viewH = fullH > 460.0 ? 460.0 : fullH;
      return SizedBox(
        height: viewH,
        child: GridView.builder(
          controller: identical(list, styles) ? gridCtrl : null,
          primary: false,
          itemCount: list.length,
          gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: cols,
            crossAxisSpacing: spacing,
            mainAxisSpacing: spacing,
            mainAxisExtent: tileH,
          ),
          itemBuilder: (_, i) {
            final s = list[i];
            return _ArtTile(
              s: s,
              selected: s['id'] == widget.selected,
              recommended: s['id'] == widget.recommended,
              posterUrl: api != null && s['hasPoster'] == true ? api.stylePosterUrl('${s['id']}') : null,
              clipAsset: _bundledClip(s),
              clipUrl: clipUrl(s),
              canPlay: canPlay(s),
              playing: playingId == s['id'],
              onTap: () => widget.onPick(s['id'] as String),
              onPlay: () => setState(() => playingId = playingId == s['id'] ? null : s['id'] as String),
            );
          },
        ),
      );
    });

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (showFilters) ...[
        TextField(
          controller: searchCtrl,
          onChanged: (_) => setState(_resetGridScroll),
          decoration: InputDecoration(
            hintText: 'Search looks or tags…',
            prefixIcon: const Icon(Icons.search, size: 18),
            isDense: true,
            suffixIcon: q.isEmpty ? null : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close, size: 18), onPressed: () => setState(() { searchCtrl.clear(); _resetGridScroll(); })),
          ),
        ),
        if (visibleCats.length > 1 || (hasCode && hasImg)) ...[
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            if (visibleCats.length > 1) ...[
              FilterChip(label: const Text('All'), selected: categoryId == null, onSelected: (_) => setState(() { categoryId = null; _resetGridScroll(); })),
              for (final c in visibleCats)
                FilterChip(
                  label: Text('${c['label']}'),
                  selected: categoryId == c['id'],
                  onSelected: (_) => setState(() { categoryId = categoryId == c['id'] ? null : c['id'] as String; _resetGridScroll(); }),
                ),
            ],
            if (hasCode && hasImg)
              FilterChip(
                avatar: const Icon(Icons.auto_awesome, size: 16),
                label: const Text('Drawn by code'),
                selected: codeOnly,
                onSelected: (v) => setState(() { codeOnly = v; _resetGridScroll(); }),
              ),
          ]),
        ],
        const SizedBox(height: 10),
      ],
      if (playing != null && api != null) ...[
        Container(
          margin: const EdgeInsets.only(bottom: 12),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: t.colorScheme.surfaceContainerHighest.withValues(alpha: .5),
            borderRadius: BorderRadius.circular(14),
            border: Border.all(color: t.colorScheme.outlineVariant),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text('${playing['label']} preview', style: const TextStyle(fontWeight: FontWeight.w700))),
              FilledButton.tonal(
                onPressed: () => widget.onPick(playing['id'] as String),
                child: Text(widget.selected == playing['id'] ? 'Selected' : 'Use this look'),
              ),
              const SizedBox(width: 4),
              IconButton(tooltip: 'Close preview', icon: const Icon(Icons.close), onPressed: () => setState(() => playingId = null)),
            ]),
            const SizedBox(height: 8),
            Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 240),
                child: ClipPlayer(
                  key: ValueKey('style-prev-${playing['id']}'),
                  asset: _bundledClip(playing),
                  url: clipUrl(playing),
                  autoPlay: true,
                  muted: true,
                ),
              ),
            ),
          ]),
        ),
      ],
      if (grouped) Padding(
        padding: const EdgeInsets.only(bottom: 8),
        child: Row(children: [
          const Icon(Icons.movie_filter_outlined, size: 18, color: Palette.seafoam),
          const SizedBox(width: 8),
          Expanded(child: Text('${samples.length} explainer-video templates', style: const TextStyle(fontWeight: FontWeight.w800))),
          Text('5s samples', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ]),
      ),
      if (styles.isEmpty && otherStyles.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Text('No looks match that filter.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        )
      else if (styles.isNotEmpty)
        gridFor(styles),
      if (sel != null) Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text('${sel['blurb']}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      ),
      if (otherStyles.isNotEmpty) ...[
        const SizedBox(height: 18),
        Row(children: [
          Text('Others', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(width: 8),
          Pill('${otherStyles.length}', color: Palette.warn),
        ]),
        const SizedBox(height: 2),
        Text('Older or one-off looks that are not part of the explainer-video samples.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 8),
        gridFor(otherStyles),
      ],
      if (api != null && all.length > 5) ...[
        const SizedBox(height: 8),
        () {
          final bundled = all.where((s) => _bundledClip(s) != null).length;
          final readyCount = all.where((s) => s['hasPreview'] == true || _bundledClip(s) != null).length;
          final running = _prevJob?['state'] == 'running';
          final logs = ((_prevJob?['log'] as List?) ?? const []).cast<String>();
          final lastLine = logs.isNotEmpty ? logs.last : '';
          return Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            FilledButton.tonalIcon(
              onPressed: running ? null : () => _generateAllPreviews(api),
              icon: running ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.movie_creation_outlined, size: 16),
              label: Text(running
                  ? 'Generating style previews…'
                  : (readyCount >= all.length ? 'Regenerate all ${all.length} previews' : 'Generate all ${all.length} previews ($readyCount/${all.length} ready)')),
            ),
            if (running && lastLine.isNotEmpty)
              Text(lastLine, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant), maxLines: 1, overflow: TextOverflow.ellipsis)
            else if (bundled > 0)
              Text('$bundled five-second samples ship with the app.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))
            else if (!previewsInstalled)
              Text('Renders all 5s 480p loops & screenshots locally.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          ]);
        }(),
      ],
    ]);
  }
}

class _ArtTile extends StatefulWidget {
  const _ArtTile({
    required this.s,
    required this.selected,
    required this.recommended,
    this.posterUrl,
    this.clipAsset,
    this.clipUrl,
    required this.canPlay,
    required this.playing,
    required this.onTap,
    required this.onPlay,
  });
  final Json s;
  final String? posterUrl, clipAsset, clipUrl;
  final bool selected, recommended, canPlay, playing;
  final VoidCallback onTap, onPlay;

  @override
  State<_ArtTile> createState() => _ArtTileState();
}

class _ArtTileState extends State<_ArtTile> {
  bool hovering = false;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final s = widget.s;
    final id = '${s['id']}';
    final th = s['theme'] as Json;
    final sw = ((s['swatch'] as List?) ?? []).cast<String>();
    final ground = _hex('${th['ground']}'), ink = _hex('${th['ink']}'), accent = _hex('${th['accent']}');
    final isCode = _isCodeStyle(s);
    final canPlayInline = !desktopVideoUnsupported && (widget.clipAsset != null || widget.clipUrl != null);
    final showInline = canPlayInline && hovering;

    final fallback = Container(
      color: ground,
      padding: const EdgeInsets.all(10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [for (final c in sw.take(4)) Container(width: 14, height: 14, margin: const EdgeInsets.only(right: 4), decoration: BoxDecoration(color: _hex(c), shape: BoxShape.circle, border: Border.all(color: ink.withValues(alpha: .3))))]),
        const Spacer(),
        Text('Aa', style: TextStyle(color: ink, fontSize: 26, fontWeight: FontWeight.w900, height: 1)),
        const SizedBox(height: 4),
        Container(height: 6, width: 54, decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(3))),
      ]),
    );

    final poster = widget.posterUrl != null
        ? Image.network(widget.posterUrl!, fit: BoxFit.cover, errorBuilder: (_, _, _) => Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback))
        : Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);

    return Semantics(
      button: true, selected: widget.selected, label: '${s['label']} art style',
      child: MouseRegion(
        onEnter: (_) { if (canPlayInline) setState(() => hovering = true); },
        onExit: (_) { if (hovering) setState(() => hovering = false); },
        child: InkWell(
          onTap: widget.onTap,
          borderRadius: BorderRadius.circular(14),
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(color: widget.selected ? cs.primary : cs.outlineVariant, width: widget.selected ? 3 : 1)),
            clipBehavior: Clip.antiAlias,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              AspectRatio(
                aspectRatio: 1.0,
                child: Stack(fit: StackFit.expand, children: [
                  poster,
                  if (showInline)
                    IgnorePointer(
                      child: ClipPlayer(
                        key: ValueKey('tile-clip-$id'),
                        asset: widget.clipAsset,
                        url: widget.clipUrl,
                        autoPlay: true,
                        muted: true,
                        fit: BoxFit.cover,
                        showControls: false,
                      ),
                    ),
                  Positioned(
                    left: 6, top: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(color: Colors.black.withValues(alpha: .68), borderRadius: BorderRadius.circular(6)),
                      child: Text(isCode ? 'Code' : 'Needs pictures', style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700)),
                    ),
                  ),
                  if (widget.canPlay)
                    Positioned(
                      right: 6, bottom: 6,
                      child: Tooltip(
                        message: widget.playing ? 'Stop sample' : 'Play 5s sample',
                        child: Material(
                          color: Colors.black.withValues(alpha: .7),
                          shape: const CircleBorder(),
                          child: InkWell(
                            customBorder: const CircleBorder(),
                            onTap: widget.onPlay,
                            child: Padding(
                              padding: const EdgeInsets.all(6),
                              child: Icon(widget.playing ? Icons.stop : Icons.play_arrow, size: 18, color: Colors.white),
                            ),
                          ),
                        ),
                      ),
                    ),
                ]),
              ),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 8, 10, 10),
                child: Row(children: [
                  Expanded(child: Text('${s['label']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13))),
                  if (widget.selected) Icon(Icons.check_circle, size: 18, color: cs.primary) else if (widget.recommended) const Icon(Icons.star_rounded, size: 18, color: Palette.warn),
                ]),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class DramaStylePicker extends StatelessWidget {
  const DramaStylePicker({super.key, required this.catalog, required this.selected, required this.onPick, this.allowNone = false});
  final Json catalog;
  final String? selected;
  final ValueChanged<String?> onPick;
  final bool allowNone;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final ds = ((catalog['dramaStyles'] as List?) ?? []).cast<Json>();
    return Column(children: [
      if (allowNone) _DramaTile(label: 'No particular style', blurb: 'Let the writer choose the shape of the story.', selected: selected == null, onTap: () => onPick(null)),
      for (final d in ds) _DramaTile(label: '${d['label']}', blurb: '${d['blurb']}', selected: d['id'] == selected, onTap: () => onPick(d['id'] as String), extra: d['id'] == selected ? 'Ends on: ${d['cliffhanger']}' : null),
    ].map((w) => Padding(padding: const EdgeInsets.only(bottom: 8), child: w)).toList()
      ..add(Padding(padding: EdgeInsets.zero, child: Text('Scene craft adapted from drama-skills: every scene has a want, an obstacle, a move and a stopping point.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)))));
  }
}

class _DramaTile extends StatelessWidget {
  const _DramaTile({required this.label, required this.blurb, required this.selected, required this.onTap, this.extra});
  final String label, blurb;
  final String? extra;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: selected ? cs.primaryContainer.withValues(alpha: .5) : null, borderRadius: BorderRadius.circular(14), border: Border.all(color: selected ? cs.primary : cs.outlineVariant, width: selected ? 2 : 1)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(selected ? Icons.radio_button_checked : Icons.radio_button_off, color: selected ? cs.primary : cs.outline),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(blurb, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
            if (extra != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(extra!, style: Theme.of(context).textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic))),
          ])),
        ]),
      ),
    );
  }
}

/// Change the look (and story style) of an existing project. Shows what will rebuild before saving.
class StyleSheet extends StatefulWidget {
  const StyleSheet({super.key});
  @override
  State<StyleSheet> createState() => _StyleSheetState();
}

class _StyleSheetState extends State<StyleSheet> {
  Json? catalog;
  String? style, dramaStyle;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    final p = Scope.read(context).project!;
    style = p['style'] as String?;
    dramaStyle = p['dramaStyle'] as String?;
    Scope.read(context).api!.catalog().then((c) { if (mounted) setState(() => catalog = c); });
  }

  Future<void> save() async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      final r = await s.api!.setStyles(s.slug!, style: style ?? '', dramaStyle: dramaStyle ?? '');
      await s.reload();
      final n = ((r['plan'] as Json)['stale'] as List).length;
      if (mounted) { Navigator.pop(context); toast(context, n == 0 ? 'Style saved' : 'Style saved · $n step${n == 1 ? '' : 's'} will update'); }
    } on ApiException catch (e) {
      if (mounted) { setState(() => busy = false); toast(context, e.message, error: true); }
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final p = Scope.of(context).project!;
    final format = '${p['format']}';
    final dramaOk = const ['drama', 'mythic', 'animated-story'].contains(format);
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
      child: catalog == null ? const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())) : SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Look & style', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('Changing the art style redraws the pictures and the layout. Your script and voice are kept.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          const SizedBox(height: 12),
          ArtStylePicker(catalog: catalog!, format: format, selected: style, onPick: (id) => setState(() => style = id)),
          if (dramaOk) ...[
            const SizedBox(height: 16),
            Text('Story style', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text('Applies the next time the script is written or improved.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            const SizedBox(height: 8),
            DramaStylePicker(catalog: catalog!, selected: dramaStyle, allowNone: format != 'drama', onPick: (id) => setState(() => dramaStyle = id)),
          ],
          const SizedBox(height: 14),
          Row(children: [
            Expanded(child: OutlinedButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))),
            const SizedBox(width: 10),
            Expanded(child: FilledButton(onPressed: busy ? null : save, child: const Text('Save style'))),
          ]),
        ]),
      ),
    );
  }
}

/// Small chip in the project header that shows the current look and opens the style sheet.
class StyleChip extends StatelessWidget {
  const StyleChip({super.key});
  @override
  Widget build(BuildContext context) {
    final p = Scope.of(context).project;
    final art = p?['artStyle'] as Json?;
    final drama = p?['dramaStyleInfo'] as Json?;
    if (p == null) return const SizedBox.shrink();
    return ActionChip(
      avatar: const Icon(Icons.palette_outlined, size: 18),
      label: Text([art?['label'] ?? 'Format look', if (drama != null) drama['label']].join(' · '), overflow: TextOverflow.ellipsis),
      onPressed: Scope.of(context).busy ? null : () => showSheet(context, (_) => const StyleSheet()),
    );
  }
}
