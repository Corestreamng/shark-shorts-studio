import 'package:flutter/material.dart';
import 'guide_screen.dart';
import '../saas/plan_screen.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/plain_checks.dart';
import 'create_short_page.dart';
import 'editor_screen.dart';
import 'project_screen.dart';
import 'resources_screen.dart';
import 'settings_screen.dart';
import '../saas/account_screen.dart';
import 'steps/video_step.dart';
import 'style_picker.dart';

void _openCreate(BuildContext context) =>
    Navigator.push(context, MaterialPageRoute(builder: (_) => const CreateShortPage()));

class HomeScreen extends StatefulWidget {
  const HomeScreen({super.key});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _search = TextEditingController();
  String _filter = 'all'; // all | ready | fix | draft | posted

  @override
  void initState() {
    super.initState();
    // Someone who pressed "Choose Creator" on the website lands on that plan.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      final want = await Scope.read(context).saas?.takeWantedPlan();
      if (want != null && mounted) await openPlan(context, want: want['plan'], per: want['per'], currency: want['in']);
    });
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  bool _matches(Json p) {
    final q = _search.text.trim().toLowerCase();
    if (q.isNotEmpty) {
      final hay = '${p['title'] ?? ''} ${p['topic'] ?? ''} ${p['slug'] ?? ''} ${p['style'] ?? ''}'.toLowerCase();
      if (!hay.contains(q)) return false;
    }
    final hasVideo = p['hasVideo'] == true;
    final qaOk = p['qaPassed'] == true;
    final qaFail = p['qaPassed'] == false;
    return switch (_filter) {
      'ready' => hasVideo && qaOk,
      'fix' => qaFail || ((p['staleCount'] as num?)?.toInt() ?? 0) > 0,
      'draft' => !hasVideo,
      'posted' => p['posted'] == true,
      _ => true,
    };
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final doctor = (s.health?['doctor'] as Json?) ?? {};
    final problems = ((doctor['checks'] as List?) ?? []).cast<Json>().where((c) => c['ok'] != true && c['required'] == true).toList();
    final filtered = s.projects.where(_matches).toList();
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: const StudioBrandTitle(),
        actions: [
          IconButton(tooltip: 'Guide', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())), icon: const Icon(Icons.help_outline)),
          if (!s.proMode && s.health?['lan'] != null) IconButton(tooltip: 'Use on your phone', onPressed: () => _showAccessSheet(context, s), icon: const Icon(Icons.phonelink)),
          if (s.proMode && !s.isSaas) IconButton(tooltip: 'Resources & models', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen())), icon: const Icon(Icons.storage_outlined)),
          if (MediaQuery.sizeOf(context).width > 500) IconButton(tooltip: 'Refresh', onPressed: s.refreshProjects, icon: const Icon(Icons.refresh)),
          if (s.isSaas)
            IconButton(tooltip: 'Settings', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const AccountScreen())), icon: Badge(isLabelVisible: ((s.account?['unreadSupport'] as num?) ?? 0) > 0, child: const Icon(Icons.account_circle_outlined)))
          else
            IconButton(tooltip: 'Settings', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())), icon: const Icon(Icons.tune)),
          const SizedBox(width: 6),
        ],
      ),
      floatingActionButton: s.projects.isEmpty ? null : FloatingActionButton.extended(
        onPressed: () => _openCreate(context),
        icon: const Icon(Icons.add),
        label: const Text('New short'),
      ),
      body: RefreshIndicator(
        onRefresh: s.refreshProjects,
        child: ListView(
          padding: const EdgeInsets.only(bottom: 100),
          children: [
            Constrained(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const _HeroStrip(),
                  const SizedBox(height: 14),
                  if (s.isSaas && (s.account?['ai'] as Map?)?['keyError'] != null)
                    Card(
                      child: ListTile(
                        leading: Icon(Icons.key_off_outlined, color: Theme.of(context).colorScheme.error),
                        title: const Text('Your AI key needs attention'),
                        subtitle: const Text('Writing is paused until it works again. Nothing is charged or moved to our AI without you.'),
                        trailing: const Text('Fix my key'),
                        onTap: () => openPlan(context),
                      ),
                    ),
                  if (s.isSaas) const PlanStrip(),
                  if (s.isSaas && '${s.saas!.content['announcement'] ?? ''}'.isNotEmpty) ...[
                    Card(child: ListTile(leading: const Icon(Icons.campaign_outlined), title: Text('${s.saas!.content['announcement']}'))),
                    const SizedBox(height: 10),
                  ],
                  if (s.proMode && !s.isSaas) ...[
                    _StudioStatusBar(problems: problems),
                    const SizedBox(height: 14),
                  ],
                  if (problems.isNotEmpty) ...[
                    _SetupBanner(problems: problems),
                    const SizedBox(height: 16),
                  ],
                  if (s.projects.isEmpty && !s.loading) ...[
                    const _Empty(),
                    if (s.catalog != null) ...[
                      const SizedBox(height: 22),
                      _StyleSpotlight(catalog: s.catalog!),
                    ],
                  ] else ...[
                    Row(
                      children: [
                        Expanded(child: Text('Your shorts', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))),
                        Pill(
                          '${filtered.length} / ${s.projects.length}',
                          color: AbyssalTokens.of(context).seafoam,
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    TextField(
                      controller: _search,
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        hintText: 'Search shorts…',
                        prefixIcon: const Icon(Icons.search, size: 18),
                        isDense: true,
                        suffixIcon: _search.text.isEmpty ? null : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close, size: 18), onPressed: () => setState(() => _search.clear())),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Wrap(spacing: 6, runSpacing: 6, children: [
                      for (final f in const [('all', 'All'), ('ready', 'Ready'), ('fix', 'Needs fix'), ('draft', 'Draft'), ('posted', 'Posted')])
                        ChoiceChip(label: Text(f.$2), selected: _filter == f.$1, onSelected: (_) => setState(() => _filter = f.$1)),
                    ]),
                    const SizedBox(height: 12),
                    if (filtered.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        child: Text('No shorts match that filter.', style: Theme.of(context).textTheme.bodySmall),
                      )
                    else
                      LayoutBuilder(builder: (c, box) {
                        final cols = box.maxWidth > 700 ? 2 : 1;
                        final w = (box.maxWidth - (cols - 1) * 12) / cols;
                        return Wrap(
                          spacing: 12,
                          runSpacing: 12,
                          children: [for (final p in filtered) SizedBox(width: w, child: _ProjectCard(p))],
                        );
                      }),
                    if (s.catalog != null) ...[
                      const SizedBox(height: 24),
                      _StyleSpotlight(catalog: s.catalog!),
                    ],
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// The first thing on screen: say what the video is about and start.
class _HeroStrip extends StatefulWidget {
  const _HeroStrip();
  @override
  State<_HeroStrip> createState() => _HeroStripState();
}

class _HeroStripState extends State<_HeroStrip> {
  final idea = TextEditingController();

  @override
  void dispose() {
    idea.dispose();
    super.dispose();
  }

  void _start() {
    final text = idea.text.trim();
    idea.clear();
    Navigator.push(context, MaterialPageRoute(builder: (_) => CreateShortPage(initialTopic: text.isEmpty ? null : text)));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return WaveBanner(
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text("What's your video about?", style: t.textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800, letterSpacing: -0.3)),
        const SizedBox(height: 12),
        TextField(
          controller: idea,
          onSubmitted: (_) => _start(),
          textInputAction: TextInputAction.go,
          decoration: const InputDecoration(hintText: 'For example: how noise-cancelling headphones work'),
        ),
        const SizedBox(height: 12),
        FilledButton.icon(
          style: FilledButton.styleFrom(backgroundColor: Palette.seafoam, foregroundColor: const Color(0xFF042229)),
          onPressed: _start,
          icon: const Icon(Icons.auto_awesome),
          label: const Text('Create video'),
        ),
      ]),
    );
  }
}

class _StudioStatusBar extends StatelessWidget {
  const _StudioStatusBar({required this.problems});
  final List<Json> problems;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final tk = AbyssalTokens.of(context);
    final lan = s.health?['lan'] as Json?;
    final urls = ((lan?['urls'] as List?) ?? const []).cast<String>();
    final host = Uri.tryParse(s.api?.base ?? '')?.authority ?? '';
    final ready = problems.isEmpty;

    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            _StatusChip(
              icon: s.hasLocalEngine ? Icons.computer : Icons.dns_outlined,
              color: tk.ok,
              label: s.hasLocalEngine ? 'Desktop studio · running' : 'Engine · $host',
              onTap: () => _showAccessSheet(context, s),
            ),
            if (lan != null)
              _StatusChip(
                icon: Icons.phonelink,
                color: tk.seafoam,
                label: urls.isNotEmpty ? 'Phone server · ${urls.first.replaceFirst('http://', '')}' : 'Phone server · port ${lan['port']}',
                onTap: () => _showAccessSheet(context, s),
              ),
            _StatusChip(
              icon: Icons.terminal,
              color: tk.fin,
              label: s.hasLocalEngine ? 'CLI · shark-shorts-studio-cli' : 'CLI · on host computer',
              onTap: () => _showAccessSheet(context, s),
            ),
            _StatusChip(
              icon: ready ? Icons.check_circle_outline : Icons.warning_amber_rounded,
              color: ready ? tk.ok : tk.warn,
              label: ready ? 'Ready for videos' : '${problems.length} setup item(s)',
              onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())),
            ),
          ],
        ),
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.icon, required this.color, required this.label, required this.onTap});
  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(99),
      onTap: onTap,
      child: Pill(label, color: color, icon: icon),
    );
  }
}

void _showAccessSheet(BuildContext context, AppState s) {
  final lan = s.health?['lan'] as Json?;
  final urls = ((lan?['urls'] as List?) ?? const []).cast<String>();
  final token = s.api?.token ?? '';
  final workspace = '${s.health?['workspace'] ?? ''}';
  final tk = AbyssalTokens.of(context);
  showSheet(
    context,
    (c) => Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const BrandMark(size: 32),
              const SizedBox(width: 10),
              Text('Studio, Mobile & CLI', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            s.hasLocalEngine
                ? 'This desktop app runs the studio engine locally, serves mobile clients on your Wi-Fi, and shares the same workspace with the CLI.'
                : 'Connected to ${s.api?.base ?? ''}.',
            style: Theme.of(c).textTheme.bodyMedium?.copyWith(color: Theme.of(c).colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 14),
          if (lan != null) ...[
            Text('Phone app / mobile browser (same Wi-Fi)', style: Theme.of(c).textTheme.labelLarge?.copyWith(color: tk.seafoam)),
            const SizedBox(height: 6),
            if (urls.isEmpty)
              Text('Local server: ${s.api?.base}', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))
            else
              for (final u in urls)
                Row(
                  children: [
                    Expanded(child: SelectableText(lan['web'] == true ? '$u/?token=$token' : u, style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
                    IconButton(tooltip: 'Copy URL', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(c, u, 'Copied server URL')),
                  ],
                ),
            Row(
              children: [
                Expanded(child: SelectableText('Token: $token', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
                IconButton(tooltip: 'Copy token', icon: const Icon(Icons.key, size: 18), onPressed: () => copyText(c, token, 'Copied token')),
              ],
            ),
            const SizedBox(height: 12),
          ],
          Text('CLI (shares the same projects & models)', style: Theme.of(c).textTheme.labelLarge?.copyWith(color: tk.seafoam)),
          const SizedBox(height: 6),
          Row(
            children: [
              const Expanded(child: SelectableText('shark-shorts-studio-cli doctor', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
              IconButton(tooltip: 'Copy command', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(c, 'shark-shorts-studio-cli doctor', 'Copied CLI command')),
            ],
          ),
          if (workspace.isNotEmpty) ...[
            const SizedBox(height: 4),
            SelectableText('Workspace: $workspace', style: Theme.of(c).textTheme.bodySmall?.copyWith(fontFamily: 'monospace')),
          ],
          const SizedBox(height: 16),
          Align(
            alignment: Alignment.centerRight,
            child: FilledButton.tonal(
              onPressed: () {
                Navigator.pop(c);
                Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen()));
              },
              child: const Text('Open Settings'),
            ),
          ),
        ],
      ),
    ),
  );
}

class _SetupBanner extends StatelessWidget {
  const _SetupBanner({required this.problems});
  final List<Json> problems;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    return Card(
      color: tk.warn.withValues(alpha: .10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: tk.warn.withValues(alpha: .45)),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Icon(Icons.checklist, color: tk.warn),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Finish setup for real videos', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 2),
                    Text(problems.map((p) => Scope.of(context).proMode ? p['label'] : plainCheck(p).$1).join(' · '), style: t.textTheme.bodySmall),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right),
            ],
          ),
        ),
      ),
    );
  }
}

class _StyleSpotlight extends StatefulWidget {
  const _StyleSpotlight({required this.catalog});
  final Json catalog;

  @override
  State<_StyleSpotlight> createState() => _StyleSpotlightState();
}

class _StyleSpotlightState extends State<_StyleSpotlight> {
  String? catId;
  String? previewId;
  final searchCtrl = TextEditingController();

  @override
  void dispose() {
    searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    final api = Scope.maybeOf(context)?.api;
    final all = ((widget.catalog['artStyles'] as List?) ?? const []).cast<Json>();
    if (all.isEmpty) return const SizedBox.shrink();
    final cats = ((widget.catalog['styleCategories'] as List?) ?? const []).cast<Json>();
    final used = {for (final s in all) '${(s['catalog'] as Json?)?['category'] ?? ''}'};
    final visibleCats = [for (final c in cats) if (used.contains(c['id'])) c];
    final q = searchCtrl.text.trim().toLowerCase();
    final list = all.where((s) {
      if (catId != null && (s['catalog'] as Json?)?['category'] != catId) return false;
      if (q.isNotEmpty) {
        final tags = (((s['catalog'] as Json?)?['tags'] as List?) ?? const []).join(' ');
        if (!'${s['label']} ${s['blurb']} ${s['id']} $tags'.toLowerCase().contains(q)) return false;
      }
      return true;
    }).toList();
    final catNames = {for (final c in cats) '${c['id']}': '${c['label']}'};
    final previewing = previewId == null ? null : all.where((s) => s['id'] == previewId).firstOrNull;

    void openWithStyle(Json s) {
      final fmts = ((s['formats'] as List?) ?? const []).cast<String>();
      Navigator.push(context, MaterialPageRoute(builder: (_) => CreateShortPage(initialStyle: '${s['id']}', initialFormat: fmts.isNotEmpty ? fmts.first : 'explainer')));
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      LayoutBuilder(builder: (context, box) {
        final title = Row(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.movie_filter_outlined, size: 20, color: Palette.seafoam),
          const SizedBox(width: 8),
          Flexible(child: Text('${all.length} Style Templates', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))),
        ]);
        final search = TextField(
          controller: searchCtrl,
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(
            hintText: 'Search ${all.length} templates…',
            prefixIcon: const Icon(Icons.search, size: 18),
            isDense: true,
            contentPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
            suffixIcon: q.isEmpty ? null : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close, size: 16), onPressed: () => setState(() => searchCtrl.clear())),
          ),
        );
        if (box.maxWidth < 560) return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [title, const SizedBox(height: 8), search]);
        return Row(children: [Expanded(child: title), SizedBox(width: 260, child: search)]);
      }),
      const SizedBox(height: 6),
      Text('Pick a look to start a video with it.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
      const SizedBox(height: 10),
      SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(children: [
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: FilterChip(label: Text('All (${all.length})'), selected: catId == null, onSelected: (_) => setState(() => catId = null)),
          ),
          for (final c in visibleCats)
            Padding(
              padding: const EdgeInsets.only(right: 6),
              child: FilterChip(
                label: Text('${c['label']}'),
                selected: catId == c['id'],
                onSelected: (_) => setState(() => catId = catId == c['id'] ? null : '${c['id']}'),
              ),
            ),
        ]),
      ),
      if (previewing != null) ...[
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(
                width: 150,
                child: ClipPlayer(
                  key: ValueKey('spot-clip-${previewing['id']}'),
                  asset: previewing['hasPreview'] == true ? sampleStyleClip(previewing) : null,
                  url: previewing['hasPreview'] == true ? api?.stylePreviewUrl('${previewing['id']}') : null,
                  autoPlay: true,
                  muted: true,
                ),
              ),
              const SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text('${previewing['label']}', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
                  IconButton(tooltip: 'Close preview', icon: const Icon(Icons.close), onPressed: () => setState(() => previewId = null)),
                ]),
                Text('${previewing['blurb'] ?? ''}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
                const SizedBox(height: 12),
                FilledButton.icon(
                  style: FilledButton.styleFrom(backgroundColor: tk.seafoam, foregroundColor: const Color(0xFF042229)),
                  onPressed: () => openWithStyle(previewing),
                  icon: const Icon(Icons.auto_awesome),
                  label: const Text('Create video in this style'),
                ),
              ])),
            ]),
          ),
        ),
      ],
      const SizedBox(height: 10),
      if (list.isEmpty)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 16),
          child: Text('No style templates match "$q".', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        )
      else
        LayoutBuilder(builder: (c, box) {
          final cols = box.maxWidth > 760 ? 4 : box.maxWidth > 500 ? 3 : 2;
          const spacing = 10.0;
          final w = (box.maxWidth - (cols - 1) * spacing) / cols;
          final tileH = w * 0.92 + 54;
          return SizedBox(
            height: 390,
            child: GridView.builder(
              primary: false,
              itemCount: list.length,
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: cols,
                crossAxisSpacing: spacing,
                mainAxisSpacing: spacing,
                mainAxisExtent: tileH,
              ),
              itemBuilder: (_, idx) {
                final s = list[idx];
                final id = '${s['id']}';
                final catLabel = catNames['${(s['catalog'] as Json?)?['category'] ?? ''}'] ?? '';
                final isPrev = previewId == id;
                final isExplainer = isSampleStyle(s);
                final th = (s['theme'] as Json?) ?? const {};
                Color hex(String? v, Color fb) {
                  if (v == null || v.isEmpty) return fb;
                  final n = int.tryParse('ff${v.replaceAll('#', '')}', radix: 16);
                  return n == null ? fb : Color(n);
                }
                final sw = ((s['swatch'] as List?) ?? const []).cast<String>();
                final ground = hex('${th['ground'] ?? ''}', Theme.of(context).colorScheme.surfaceContainerHighest);
                final ink = hex('${th['ink'] ?? ''}', Theme.of(context).colorScheme.onSurface);
                final accent = hex('${th['accent'] ?? ''}', Palette.seafoam);
                final fallback = Container(
                  color: ground,
                  padding: const EdgeInsets.fromLTRB(10, 28, 10, 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      for (final c in sw.take(4))
                        Container(width: 12, height: 12, margin: const EdgeInsets.only(right: 4), decoration: BoxDecoration(color: hex(c, accent), shape: BoxShape.circle, border: Border.all(color: ink.withValues(alpha: .3)))),
                    ]),
                    const Spacer(),
                    Text('Aa', style: TextStyle(color: ink, fontSize: 24, fontWeight: FontWeight.w900, height: 1)),
                    const SizedBox(height: 4),
                    Container(height: 5, width: 46, decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(3))),
                  ]),
                );
                final poster = api != null && s['hasPoster'] == true
                    ? Image.network(api.stylePosterUrl(id), fit: BoxFit.cover, errorBuilder: (_, _, _) => Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback))
                    : Image.asset('assets/styles/$id.webp', fit: BoxFit.cover, errorBuilder: (_, _, _) => fallback);
                return Semantics(
                  button: true,
                  label: '${s['label']} template',
                  child: Card(
                    margin: EdgeInsets.zero,
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () => openWithStyle(s),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Expanded(
                          child: Stack(fit: StackFit.expand, children: [
                            poster,
                            if (catLabel.isNotEmpty)
                              Positioned(
                                left: 6, top: 6,
                                child: Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                  decoration: BoxDecoration(color: Colors.black.withValues(alpha: .72), borderRadius: BorderRadius.circular(6)),
                                  child: Text(catLabel, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700)),
                                ),
                              ),
                            Positioned(
                              right: 6, top: 6,
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                decoration: BoxDecoration(
                                  color: (isExplainer ? Palette.seafoam : const Color(0xFF7C4DFF)).withValues(alpha: .88),
                                  borderRadius: BorderRadius.circular(6),
                                ),
                                child: Text(isExplainer ? 'Explainer' : 'HyperFrames', style: const TextStyle(color: Colors.white, fontSize: 9, fontWeight: FontWeight.w800)),
                              ),
                            ),
                            if (s['hasPreview'] == true)
                              Positioned(
                                right: 6, bottom: 6,
                                child: Material(
                                  color: Colors.black.withValues(alpha: .72),
                                  shape: const CircleBorder(),
                                  child: InkWell(
                                    customBorder: const CircleBorder(),
                                    onTap: () => setState(() => previewId = isPrev ? null : id),
                                    child: Padding(
                                      padding: const EdgeInsets.all(5),
                                      child: Icon(isPrev ? Icons.stop : Icons.play_arrow, size: 17, color: Colors.white),
                                    ),
                                  ),
                                ),
                              ),
                          ]),
                        ),
                        Padding(
                          padding: const EdgeInsets.fromLTRB(9, 7, 9, 8),
                          child: Row(children: [
                            Expanded(child: Text('${s['label']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 12.5))),
                            const Icon(Icons.arrow_forward, size: 14, color: Palette.seafoam),
                          ]),
                        ),
                      ]),
                    ),
                  ),
                );
              },
            ),
          );
        }),
    ]);
  }
}

class _Empty extends StatelessWidget {
  const _Empty();

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 44),
        child: Center(
          child: Column(
            children: [
              const BrandMark(size: 56),
              const SizedBox(height: 16),
              Text('Make your first short', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              Text(
                'Type your idea above. You get a script, a voice, pictures and a video you can change.',
                textAlign: TextAlign.center,
                style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant),
              ),
              const SizedBox(height: 18),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: tk.seafoam, foregroundColor: tk.isDark ? const Color(0xFF042229) : Colors.white),
                onPressed: () => _openCreate(context),
                icon: const Icon(Icons.add),
                label: const Text('New short'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard(this.p);
  final Json p;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    final formatId = formatIdOf(p['format']);
    final tint = formatTint(formatId);
    final hasScript = p['hasScript'] == true;
    final hasVideo = p['hasVideo'] == true;
    final upToDate = p['upToDate'] == true;
    final qa = p['qaPassed'];
    final qaWarns = (p['qaWarnings'] as num?)?.toInt() ?? 0;
    Widget status;
    if (p['posted'] == true && upToDate) {
      status = Pill('Posted', color: tk.ok, icon: Icons.send_outlined);
    } else if (!hasScript) {
      status = Pill('Needs script', color: tk.warn, icon: Icons.edit_note);
    } else if (!hasVideo) {
      status = Pill('Draft', color: tk.seafoam, icon: Icons.construction);
    } else if (!upToDate) {
      status = Pill('Needs updating', color: tk.warn, icon: Icons.sync_problem);
    } else if (qa == false) {
      status = Pill('Fix issues', color: tk.bad, icon: Icons.flag_outlined);
    } else if (qaWarns > 0) {
      status = Pill('$qaWarns warning${qaWarns == 1 ? '' : 's'}', color: tk.warn, icon: Icons.warning_amber_rounded);
    } else {
      status = Pill('Ready', color: tk.ok, icon: Icons.check_circle_outline);
    }

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () async {
          final s = Scope.read(context);
          // A finished video opens in the editor; one still being made opens on its next step.
          Navigator.push(context, MaterialPageRoute(builder: (_) => p['hasVideo'] == true ? const EditorScreen(standalone: true) : const ProjectScreen()));
          await s.open(p['slug'] as String);
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [tint.withValues(alpha: .26), tk.teal.withValues(alpha: .35)],
                      ),
                      borderRadius: BorderRadius.circular(13),
                      border: Border.all(color: tint.withValues(alpha: .55)),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: p['thumb'] == null || Scope.of(context).api == null
                        ? Icon(formatIcon(formatId), color: tint)
                        : Image.network(Scope.of(context).api!.frameUrl('${p['slug']}', '${p['thumb']}', 0), fit: BoxFit.cover, errorBuilder: (_, _, _) => Icon(formatIcon(formatId), color: tint)),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          '${p['title'] ?? p['topic']}',
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            status,
                            Pill(prettyFormat(formatId), color: tint),
                          ],
                        ),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right, color: t.colorScheme.onSurfaceVariant),
                ],
              ),
              const SizedBox(height: 14),
              PipelineDots(
                hasScript: hasScript,
                hasVideo: hasVideo,
                upToDate: upToDate,
                qaPassed: qa,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
