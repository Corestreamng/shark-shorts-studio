import 'package:flutter/material.dart';
import 'guide_screen.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'new_project_sheet.dart';
import 'project_screen.dart';
import 'resources_screen.dart';
import 'settings_screen.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final doctor = (s.health?['doctor'] as Json?) ?? {};
    final problems = ((doctor['checks'] as List?) ?? []).cast<Json>().where((c) => c['ok'] != true && c['required'] == true).toList();
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: const StudioBrandTitle(),
        actions: [
          IconButton(tooltip: 'Guide', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())), icon: const Icon(Icons.help_outline)),
          IconButton(tooltip: 'Resources & models', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen())), icon: const Icon(Icons.storage_outlined)),
          IconButton(tooltip: 'Refresh', onPressed: s.refreshProjects, icon: const Icon(Icons.refresh)),
          IconButton(tooltip: 'Settings', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())), icon: const Icon(Icons.tune)),
          const SizedBox(width: 6),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showSheet(context, (_) => const NewProjectSheet()),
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
                  _HeroStrip(problems: problems),
                  const SizedBox(height: 12),
                  _StudioStatusBar(problems: problems),
                  const SizedBox(height: 14),
                  if (problems.isNotEmpty) ...[
                    _SetupBanner(problems: problems),
                    const SizedBox(height: 16),
                  ],
                  if (s.projects.isEmpty && !s.loading)
                    const _Empty()
                  else ...[
                    Row(
                      children: [
                        Expanded(child: Text('Your shorts', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800))),
                        Pill(
                          '${s.projects.length} project${s.projects.length == 1 ? '' : 's'}',
                          color: AbyssalTokens.of(context).seafoam,
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    LayoutBuilder(builder: (c, box) {
                      final cols = box.maxWidth > 700 ? 2 : 1;
                      final w = (box.maxWidth - (cols - 1) * 12) / cols;
                      return Wrap(
                        spacing: 12,
                        runSpacing: 12,
                        children: [for (final p in s.projects) SizedBox(width: w, child: _ProjectCard(p))],
                      );
                    }),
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

class _HeroStrip extends StatelessWidget {
  const _HeroStrip({required this.problems});
  final List<Json> problems;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final ready = problems.isEmpty;
    final resolved = ((s.health?['doctor'] as Json?)?['resolved'] as Json?) ?? {};
    final tts = '${resolved['tts'] ?? 'silent'}';
    final llm = '${resolved['llm'] ?? 'auto'}';

    return WaveBanner(
      padding: const EdgeInsets.all(20),
      child: LayoutBuilder(
        builder: (context, box) {
          final wide = box.maxWidth > 540;
          final copy = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  Pill(
                    ready ? 'Studio Ready' : '${problems.length} Setup Item(s)',
                    color: ready ? Palette.ok : Palette.warn,
                    icon: ready ? Icons.check_circle_outline : Icons.warning_amber_rounded,
                  ),
                  Pill(
                    'Writer: $llm · Voice: $tts',
                    color: const Color(0xFFBFEEE8),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              Text(
                'Cut sharper vertical stories.',
                style: t.textTheme.headlineSmall?.copyWith(color: Colors.white, fontWeight: FontWeight.w800, letterSpacing: -0.3),
              ),
              const SizedBox(height: 4),
              Text(
                s.hasLocalEngine
                    ? 'Desktop studio, LAN phone server, and CLI running together on one shared workspace.'
                    : 'Connected to ${s.api?.base ?? ''} for script writing, voicing, rendering, and QA.',
                style: t.textTheme.bodyMedium?.copyWith(color: const Color(0xFFBFEEE8).withValues(alpha: .88)),
              ),
            ],
          );

          final actions = Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: Palette.seafoam,
                  foregroundColor: const Color(0xFF042229),
                ),
                onPressed: () => showSheet(context, (_) => const NewProjectSheet()),
                icon: const Icon(Icons.add),
                label: const Text('New short'),
              ),
              OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: const Color(0xFFBFEEE8),
                  side: BorderSide(color: const Color(0xFF5FE3D2).withValues(alpha: .45)),
                ),
                onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen())),
                icon: const Icon(Icons.storage_outlined, size: 18),
                label: const Text('Resources'),
              ),
            ],
          );

          if (!wide) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [copy, const SizedBox(height: 14), actions],
            );
          }
          return Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(child: copy),
              const SizedBox(width: 16),
              actions,
            ],
          );
        },
      ),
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
              label: 'CLI · shark-shorts-studio-cli',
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
                    Text(problems.map((p) => p['label']).join(' · '), style: t.textTheme.bodySmall),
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
                'Pick a format, give a topic, and the studio guides you from script to a ready-to-post video.',
                textAlign: TextAlign.center,
                style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant),
              ),
              const SizedBox(height: 18),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: tk.seafoam, foregroundColor: tk.isDark ? const Color(0xFF042229) : Colors.white),
                onPressed: () => showSheet(context, (_) => const NewProjectSheet()),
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
    Widget status;
    if (!hasScript) {
      status = Pill('Needs script', color: tk.warn, icon: Icons.edit_note);
    } else if (!hasVideo) {
      status = Pill('Draft', color: tk.seafoam, icon: Icons.construction);
    } else if (!upToDate) {
      status = Pill('${p['staleCount']} to rebuild', color: tk.warn, icon: Icons.sync_problem);
    } else if (qa == false) {
      status = Pill('Fix issues', color: tk.bad, icon: Icons.flag_outlined);
    } else {
      status = Pill('Ready', color: tk.ok, icon: Icons.check_circle_outline);
    }

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: () async {
          final s = Scope.read(context);
          Navigator.push(context, MaterialPageRoute(builder: (_) => const ProjectScreen()));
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
                    child: Icon(formatIcon(formatId), color: tint),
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
