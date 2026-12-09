import 'package:flutter/material.dart';
import 'guide_screen.dart';
import '../api.dart';
import '../main.dart';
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
        title: const Text('Shark Shorts Studio', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(tooltip: 'Guide', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())), icon: const Icon(Icons.help_outline)),
          IconButton(tooltip: 'Resources & models', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen())), icon: const Icon(Icons.storage_outlined)),
          IconButton(tooltip: 'Refresh', onPressed: s.refreshProjects, icon: const Icon(Icons.refresh)),
          IconButton(tooltip: 'Settings', onPressed: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())), icon: const Icon(Icons.tune)),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => showSheet(context, (_) => const NewProjectSheet()),
        icon: const Icon(Icons.add),
        label: const Text('New short'),
      ),
      body: RefreshIndicator(
        onRefresh: s.refreshProjects,
        child: ListView(padding: const EdgeInsets.only(bottom: 100), children: [
          Constrained(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (problems.isNotEmpty) ...[
                _SetupBanner(problems: problems),
                const SizedBox(height: 14),
              ],
              if (s.projects.isEmpty && !s.loading) const _Empty() else ...[
                Text('Your shorts', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
                const SizedBox(height: 10),
                LayoutBuilder(builder: (c, box) {
                  final cols = box.maxWidth > 700 ? 2 : 1;
                  final w = (box.maxWidth - (cols - 1) * 12) / cols;
                  return Wrap(spacing: 12, runSpacing: 12, children: [for (final p in s.projects) SizedBox(width: w, child: _ProjectCard(p))]);
                }),
              ],
            ]),
          ),
        ]),
      ),
    );
  }
}

class _SetupBanner extends StatelessWidget {
  const _SetupBanner({required this.problems});
  final List<Json> problems;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Card(
      color: Palette.warn.withValues(alpha: .12),
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(children: [
            const Icon(Icons.checklist, color: Palette.warn),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Finish setup for real videos', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(problems.map((p) => p['label']).join(' · '), style: t.textTheme.bodySmall),
              ]),
            ),
            const Icon(Icons.chevron_right),
          ]),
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
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 48),
      child: Column(children: [
        Icon(Icons.movie_filter_outlined, size: 64, color: t.colorScheme.primary.withValues(alpha: .7)),
        const SizedBox(height: 14),
        Text('Make your first short', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Text('Pick a format, give a topic, and the studio guides you from script to a ready-to-post video.', textAlign: TextAlign.center, style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 18),
        FilledButton.icon(onPressed: () => showSheet(context, (_) => const NewProjectSheet()), icon: const Icon(Icons.add), label: const Text('New short')),
      ]),
    );
  }
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard(this.p);
  final Json p;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final hasVideo = p['hasVideo'] == true;
    final upToDate = p['upToDate'] == true;
    final qa = p['qaPassed'];
    Widget status;
    if (p['hasScript'] != true) {
      status = const Pill('Needs script', color: Palette.warn, icon: Icons.edit_note);
    } else if (!hasVideo) {
      status = const Pill('Draft', icon: Icons.construction);
    } else if (!upToDate) {
      status = Pill('${p['staleCount']} to rebuild', color: Palette.warn, icon: Icons.sync_problem);
    } else if (qa == false) {
      status = const Pill('Fix issues', color: Palette.bad, icon: Icons.flag_outlined);
    } else {
      status = const Pill('Ready', color: Palette.ok, icon: Icons.check_circle_outline);
    }
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(18),
        onTap: () async {
          final s = Scope.read(context);
          Navigator.push(context, MaterialPageRoute(builder: (_) => const ProjectScreen()));
          await s.open(p['slug'] as String);
        },
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(children: [
            Container(
              width: 46,
              height: 46,
              decoration: BoxDecoration(color: t.colorScheme.primaryContainer, borderRadius: BorderRadius.circular(14)),
              child: Icon(formatIcon('${p['format']}'), color: t.colorScheme.onPrimaryContainer),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${p['title'] ?? p['topic']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [status, Text(prettyFormat('${p['format']}'), style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))]),
              ]),
            ),
            const Icon(Icons.chevron_right),
          ]),
        ),
      ),
    );
  }
}
