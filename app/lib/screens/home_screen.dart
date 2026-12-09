import 'package:flutter/material.dart';
import 'guide_screen.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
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
              _StudioStatusBar(problems: problems),
              const SizedBox(height: 12),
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

class _StudioStatusBar extends StatelessWidget {
  const _StudioStatusBar({required this.problems});
  final List<Json> problems;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final lan = s.health?['lan'] as Json?;
    final urls = ((lan?['urls'] as List?) ?? const []).cast<String>();
    final host = Uri.tryParse(s.api?.base ?? '')?.authority ?? '';
    final ready = problems.isEmpty;

    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          _StatusChip(
            icon: s.hasLocalEngine ? Icons.computer : Icons.dns_outlined,
            color: Palette.ok,
            label: s.hasLocalEngine ? 'Desktop studio · running' : 'Engine · $host',
            onTap: () => _showAccessSheet(context, s),
          ),
          if (lan != null)
            _StatusChip(
              icon: Icons.phonelink,
              color: t.colorScheme.primary,
              label: urls.isNotEmpty ? 'Phone server · ${urls.first.replaceFirst('http://', '')}' : 'Phone server · port ${lan['port']}',
              onTap: () => _showAccessSheet(context, s),
            ),
          _StatusChip(
            icon: Icons.terminal,
            color: t.colorScheme.secondary,
            label: 'CLI · shark-shorts-studio-cli',
            onTap: () => _showAccessSheet(context, s),
          ),
          _StatusChip(
            icon: ready ? Icons.check_circle_outline : Icons.warning_amber_rounded,
            color: ready ? Palette.ok : Palette.warn,
            label: ready ? 'Ready for videos' : '${problems.length} setup item(s)',
            onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => const SettingsScreen())),
          ),
        ]),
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
  showSheet(
    context,
    (c) => Padding(
      padding: const EdgeInsets.all(20),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Studio, Mobile & CLI', style: Theme.of(c).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
        const SizedBox(height: 6),
        Text(
          s.hasLocalEngine
              ? 'This desktop app runs the studio engine locally, serves mobile clients on your Wi-Fi, and shares the same workspace with the CLI.'
              : 'Connected to ${s.api?.base ?? ''}.',
        ),
        const SizedBox(height: 14),
        if (lan != null) ...[
          Text('Phone app / mobile browser (same Wi-Fi)', style: Theme.of(c).textTheme.labelLarge),
          const SizedBox(height: 6),
          if (urls.isEmpty) Text('Local server: ${s.api?.base}', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))
          else for (final u in urls)
            Row(children: [
              Expanded(child: SelectableText(lan['web'] == true ? '$u/?token=$token' : u, style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
              IconButton(tooltip: 'Copy URL', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(c, u, 'Copied server URL')),
            ]),
          Row(children: [
            Expanded(child: SelectableText('Token: $token', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
            IconButton(tooltip: 'Copy token', icon: const Icon(Icons.key, size: 18), onPressed: () => copyText(c, token, 'Copied token')),
          ]),
          const SizedBox(height: 12),
        ],
        Text('CLI (shares the same projects & models)', style: Theme.of(c).textTheme.labelLarge),
        const SizedBox(height: 6),
        Row(children: [
          const Expanded(child: SelectableText('shark-shorts-studio-cli doctor', style: TextStyle(fontFamily: 'monospace', fontSize: 12))),
          IconButton(tooltip: 'Copy command', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(c, 'shark-shorts-studio-cli doctor', 'Copied CLI command')),
        ]),
        if (workspace.isNotEmpty) ...[
          const SizedBox(height: 4),
          SelectableText('Workspace: $workspace', style: Theme.of(c).textTheme.bodySmall?.copyWith(fontFamily: 'monospace')),
        ],
        const SizedBox(height: 14),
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
      ]),
    ),
  );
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
