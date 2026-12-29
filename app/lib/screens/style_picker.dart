import 'dart:async';
import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../api.dart';
import '../main.dart';
import '../saas/saas_api.dart' show saasApiUrl;
import '../widgets/common.dart';
import '../widgets/video_opener.dart';
import 'steps/video_step.dart';

List<Json> artStylesFor(Json? catalog, String format) =>
    ((catalog?['artStyles'] as List?) ?? []).cast<Json>().where((s) => ((s['formats'] as List?) ?? []).contains(format)).toList();

Color _hex(String h) => Color(int.parse('ff${h.replaceAll('#', '')}', radix: 16));

bool _isCodeStyle(Json s) => (s['catalog'] as Json?)?['engine'] == 'code' || s['graphics'] == 'code';

/// A Film motion style (continuous cinematic stage).
bool _isSampleStyle(Json s) => '${s['explainerExample'] ?? ''}'.isNotEmpty || '${(s['catalog'] as Json?)?['engine'] ?? ''}' == 'film';

/// The bundled 5-second moving sample clip that ships in self-host builds.
/// Hosted (SaaS) builds strip `assets/previews/` and stream clips from `/api/styles/:id/preview` instead.
String? sampleStyleClip(Json s) => saasApiUrl.isNotEmpty ? null : 'assets/previews/${s['id']}.mp4';
bool isSampleStyle(Json s) => _isSampleStyle(s);
String? _bundledClip(Json s) => sampleStyleClip(s);

/// Human-readable engine badge for a style card.
String _engineLabel(Json s) => _isSampleStyle(s) ? 'Film' : _isCodeStyle(s) ? 'SharkFrames' : 'Pictures';

/// Organized catalog browser for art styles: mixed Film, SharkFrames, and Picture styles divided by category,
/// with engine badges, search, offline poster thumbnails, and one-at-a-time bundled loop previews.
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
  String? engineFilter; // null = all, 'explainer' (Film), 'hyperframes' (SharkFrames)
  bool codeOnly = false;
  bool favoritesOnly = false;
  Set<String> favorites = {};
  List<String> recents = [];
  String? playingId;
  final searchCtrl = TextEditingController();
  final gridCtrl = ScrollController();

  @override
  void initState() {
    super.initState();
    SharedPreferences.getInstance().then((p) {
      if (!mounted) return;
      final saved = p.getStringList('favoriteStyles') ?? const [];
      final rec = p.getStringList('recentStyles') ?? const [];
      if (saved.isNotEmpty || rec.isNotEmpty) {
        setState(() {
          favorites = saved.toSet();
          recents = rec;
        });
      }
    });
  }

  Future<void> _recordRecent(String id) async {
    final next = [id, ...recents.where((x) => x != id)].take(8).toList();
    setState(() => recents = next);
    final p = await SharedPreferences.getInstance();
    await p.setStringList('recentStyles', next);
  }

  Future<void> _toggleFav(String id) async {
    setState(() {
      if (favorites.contains(id)) {
        favorites.remove(id);
      } else {
        favorites.add(id);
      }
    });
    final p = await SharedPreferences.getInstance();
    await p.setStringList('favoriteStyles', favorites.toList());
  }

  @override
  void dispose() {
    searchCtrl.dispose();
    gridCtrl.dispose();
    super.dispose();
  }

  void _resetGridScroll() {
    if (!gridCtrl.hasClients) return;
    gridCtrl.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.fastOutSlowIn);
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
    final hasExplainer = all.any(_isSampleStyle), hasHyperframes = all.any((s) => !_isSampleStyle(s));
    final q = searchCtrl.text.trim().toLowerCase();

    bool matches(Json s) {
      final cat = (s['catalog'] as Json?)?['category'];
      if (favoritesOnly && !favorites.contains(s['id'])) return false;
      if (categoryId != null && cat != categoryId) return false;
      if (engineFilter == 'explainer' && !_isSampleStyle(s)) return false;
      if (engineFilter == 'hyperframes' && _isSampleStyle(s)) return false;
      if (codeOnly && !_isCodeStyle(s)) return false;
      if (q.isNotEmpty) {
        final tags = (((s['catalog'] as Json?)?['tags'] as List?) ?? const []).join(' ');
        final hay = '${s['label']} ${s['blurb']} ${s['id']} ${_engineLabel(s)} $tags'.toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }

    final filtered = all.where(matches).toList();
    final sel = all.where((s) => s['id'] == widget.selected).firstOrNull;
    final playing = playingId == null ? null : all.where((s) => s['id'] == playingId).firstOrNull;

    final api = Scope.maybeOf(context)?.api;
    final proMode = Scope.maybeOf(context)?.proMode ?? false;
    final showFilters = visibleCats.length > 1 || all.length > 5;
    final recentItems = [
      for (final id in recents)
        if (all.any((s) => s['id'] == id)) all.firstWhere((s) => s['id'] == id),
    ];
    bool canPlay(Json s) => s['hasPreview'] == true;
    String? clipUrl(Json s) => api != null && s['hasPreview'] == true ? api.stylePreviewUrl('${s['id']}') : null;

    Widget gridFor(List<Json> list, {bool scrollable = false}) => LayoutBuilder(builder: (c, box) {
      final cols = box.maxWidth > 700 ? 4 : box.maxWidth > 420 ? 3 : 2;
      const spacing = 10.0;
      final w = (box.maxWidth - (cols - 1) * spacing) / cols;
      final tileH = w + 42.0;
      final grid = GridView.builder(
        controller: scrollable ? gridCtrl : null,
        shrinkWrap: !scrollable,
        physics: scrollable ? null : const NeverScrollableScrollPhysics(),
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
            favorite: favorites.contains(s['id']),
            posterUrl: api != null && s['hasPoster'] == true ? api.stylePosterUrl('${s['id']}') : null,
            clipAsset: _bundledClip(s),
            clipUrl: clipUrl(s),
            canPlay: canPlay(s),
            playing: playingId == s['id'],
            onTap: () {
              _recordRecent(s['id'] as String);
              widget.onPick(s['id'] as String);
            },
            onPlay: () => setState(() => playingId = playingId == s['id'] ? null : s['id'] as String),
            onToggleFav: () => _toggleFav('${s['id']}'),
          );
        },
      );
      if (!scrollable) return grid;
      final rows = (list.length / cols).ceil();
      final fullH = rows * tileH + (rows - 1) * spacing;
      final viewH = fullH > 460.0 ? 460.0 : fullH;
      return SizedBox(height: viewH, child: grid);
    });

    final List<Widget> children = [];

    if (showFilters) {
      children.add(TextField(
        controller: searchCtrl,
        onChanged: (_) => setState(_resetGridScroll),
        decoration: InputDecoration(
          hintText: 'Search looks, engines or tags…',
          prefixIcon: const Icon(Icons.search, size: 18),
          isDense: true,
          suffixIcon: q.isEmpty ? null : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close, size: 18), onPressed: () => setState(() { searchCtrl.clear(); _resetGridScroll(); })),
        ),
      ));
      if (visibleCats.length > 1 || (hasCode && hasImg) || (hasExplainer && hasHyperframes)) {
        children.add(const SizedBox(height: 8));
        children.add(Wrap(spacing: 6, runSpacing: 6, children: [
          if (visibleCats.length > 1) ...[
            FilterChip(label: const Text('All'), selected: categoryId == null && !favoritesOnly, onSelected: (_) => setState(() { categoryId = null; favoritesOnly = false; _resetGridScroll(); })),
            if (favorites.isNotEmpty || favoritesOnly)
              FilterChip(
                avatar: const Icon(Icons.star_rounded, size: 16, color: Palette.warn),
                label: Text('Favorites (${favorites.length})'),
                selected: favoritesOnly,
                onSelected: (v) => setState(() { favoritesOnly = v; _resetGridScroll(); }),
              ),
            for (final c in visibleCats)
              FilterChip(
                label: Text('${c['label']}'),
                selected: categoryId == c['id'],
                onSelected: (_) => setState(() { categoryId = categoryId == c['id'] ? null : c['id'] as String; _resetGridScroll(); }),
              ),
          ],
          if (hasExplainer && hasHyperframes) ...[
            FilterChip(
              avatar: const Icon(Icons.movie_filter_outlined, size: 16),
              label: const Text('Film'),
              selected: engineFilter == 'explainer',
              onSelected: (v) => setState(() { engineFilter = v ? 'explainer' : null; _resetGridScroll(); }),
            ),
            FilterChip(
              avatar: const Icon(Icons.layers_outlined, size: 16),
              label: const Text('SharkFrames'),
              selected: engineFilter == 'hyperframes',
              onSelected: (v) => setState(() { engineFilter = v ? 'hyperframes' : null; _resetGridScroll(); }),
            ),
          ],
          if (hasCode && hasImg && proMode)
            FilterChip(
              avatar: const Icon(Icons.auto_awesome, size: 16),
              label: const Text('Drawn by code'),
              selected: codeOnly,
              onSelected: (v) => setState(() { codeOnly = v; _resetGridScroll(); }),
            ),
        ]));
        if (recentItems.isNotEmpty) {
          children.add(const SizedBox(height: 8));
          children.add(SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: Text('Recent:', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant, fontWeight: FontWeight.w700)),
              ),
              for (final r in recentItems)
                Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: ActionChip(
                    label: Text('${r['label']}', style: const TextStyle(fontSize: 12)),
                    backgroundColor: r['id'] == widget.selected ? t.colorScheme.primaryContainer : null,
                    onPressed: () {
                      _recordRecent(r['id'] as String);
                      widget.onPick(r['id'] as String);
                    },
                  ),
                ),
            ]),
          ));
        }
        children.add(const SizedBox(height: 10));
      }
    }

    if (playing != null) {
      children.add(Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: t.colorScheme.surfaceContainerHighest.withValues(alpha: .5),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: t.colorScheme.outlineVariant),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(child: Text('${playing['label']} · ${_engineLabel(playing)}', style: const TextStyle(fontWeight: FontWeight.w700))),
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
      ));
    }

    children.add(Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Row(children: [
        const Icon(Icons.movie_filter_outlined, size: 18, color: Palette.seafoam),
        const SizedBox(width: 8),
        Expanded(child: Text(
          '${filtered.length} style${filtered.length == 1 ? '' : 's'}'
          '${hasHyperframes ? ' (Film + SharkFrames)' : ''}',
          style: const TextStyle(fontWeight: FontWeight.w800),
        )),
        Builder(builder: (_) {
          final withClips = filtered.where((s) => s['hasPreview'] == true).length;
          return Text(
            withClips == filtered.length ? 'bundled 5s samples' : '$withClips/${filtered.length} with 5s sample',
            style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
          );
        }),
      ]),
    ));

    if (filtered.isEmpty) {
      children.add(Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: Text('No looks match that filter.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      ));
    } else if (categoryId == null && !favoritesOnly && q.isEmpty && visibleCats.length > 1) {
      // Real divider is category: show Film + SharkFrames + Picture styles mixed together inside each category section.
      for (final c in visibleCats) {
        final inCat = filtered.where((s) => (s['catalog'] as Json?)?['category'] == c['id']).toList();
        if (inCat.isEmpty) continue;
        children.add(Padding(
          padding: const EdgeInsets.only(top: 10, bottom: 6),
          child: Row(children: [
            Expanded(child: Text('${c['label']}', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800))),
            Text('${inCat.length}', style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          ]),
        ));
        children.add(gridFor(inCat));
      }
      final uncat = filtered.where((s) => !usedCatIds.contains((s['catalog'] as Json?)?['category'])).toList();
      if (uncat.isNotEmpty) children.add(gridFor(uncat));
    } else {
      children.add(gridFor(filtered, scrollable: true));
    }

    if (sel != null) {
      children.add(Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text('${sel['blurb']}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      ));
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: children);
  }
}

class _ArtTile extends StatefulWidget {
  const _ArtTile({
    required this.s,
    required this.selected,
    required this.recommended,
    this.favorite = false,
    this.posterUrl,
    this.clipAsset,
    this.clipUrl,
    required this.canPlay,
    required this.playing,
    required this.onTap,
    required this.onPlay,
    this.onToggleFav,
  });
  final Json s;
  final String? posterUrl, clipAsset, clipUrl;
  final bool selected, recommended, favorite, canPlay, playing;
  final VoidCallback onTap, onPlay;
  final VoidCallback? onToggleFav;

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
    final sw = (s['swatch'] as List).cast<String>();
    final ground = _hex('${th['ground']}'), ink = _hex('${th['ink']}'), accent = _hex('${th['accent']}');
    final isCode = _isCodeStyle(s);
    final proMode = Scope.maybeOf(context)?.proMode ?? true;
    final canPlayInline = !desktopVideoUnsupported && (widget.clipAsset != null || widget.clipUrl != null);
    final showInline = canPlayInline && hovering;

    final fallback = Container(
      color: ground,
      padding: const EdgeInsets.fromLTRB(10, 10, 10, 34),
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
                  if (proMode && isCode)
                    Positioned(
                      left: 6, top: 6,
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(color: Colors.black.withValues(alpha: .68), borderRadius: BorderRadius.circular(6)),
                        child: const Text('Code', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700)),
                      ),
                    ),
                  Positioned(
                    right: 6, top: 6,
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                      decoration: BoxDecoration(
                        color: (_isSampleStyle(s) ? Palette.seafoam : isCode ? const Color(0xFF7C4DFF) : Palette.warn).withValues(alpha: .9),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(_engineLabel(s), style: TextStyle(color: (_isSampleStyle(s) || isCode) ? Colors.white : Colors.black, fontSize: 9, fontWeight: FontWeight.w800)),
                    ),
                  ),
                  if (widget.onToggleFav != null)
                    Positioned(
                      left: 6, bottom: 6,
                      child: Material(
                        color: Colors.black.withValues(alpha: .55),
                        shape: const CircleBorder(),
                        child: InkWell(
                          customBorder: const CircleBorder(),
                          onTap: widget.onToggleFav,
                          child: Padding(
                            padding: const EdgeInsets.all(5),
                            child: Icon(widget.favorite ? Icons.star_rounded : Icons.star_outline_rounded, size: 16, color: widget.favorite ? Palette.warn : Colors.white),
                          ),
                        ),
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
    final format = formatIdOf(p['format']);
    final dramaOk = const ['drama', 'mythic', 'animated-story'].contains(format);
    final maxH = MediaQuery.sizeOf(context).height * 0.85;
    return SizedBox(
      height: maxH,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 16),
        child: catalog == null
            ? const Center(child: CircularProgressIndicator())
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Look & style', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 4),
                Text('Changing the art style redraws the pictures and the layout. Your script and voice are kept.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                const SizedBox(height: 12),
                Expanded(
                  child: SingleChildScrollView(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      ArtStylePicker(catalog: catalog!, format: format, selected: style, onPick: (id) => setState(() => style = id)),
                      if (dramaOk) ...[
                        const SizedBox(height: 16),
                        Text('Story style', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                        const SizedBox(height: 4),
                        Text('Applies the next time the script is written or improved.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                        const SizedBox(height: 8),
                        DramaStylePicker(catalog: catalog!, selected: dramaStyle, allowNone: format != 'drama', onPick: (id) => setState(() => dramaStyle = id)),
                      ],
                      const SizedBox(height: 12),
                    ]),
                  ),
                ),
                const Divider(height: 16),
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