import 'package:flutter/material.dart';
import 'guide_screen.dart';
import '../api.dart';
import '../main.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'sheets.dart';
import 'step_guide.dart';
import 'steps/script_step.dart';
import 'steps/voice_step.dart';
import 'steps/pictures_step.dart';
import 'steps/video_step.dart';
import 'steps/publish_step.dart';

enum StepId { script, voice, pictures, video, publish }

extension StepInfo on StepId {
  String get label => const ['Script', 'Voice', 'Pictures', 'Video', 'Publish'][index];
  IconData get icon => const [Icons.edit_note, Icons.record_voice_over_outlined, Icons.image_outlined, Icons.movie_outlined, Icons.rocket_launch_outlined][index];
}

/// done | todo | stale — derived purely from the server's dependency graph.
String stepStatus(List<Json> nodes, Json? qa, StepId s) {
  bool ok(Json n) => n['status'] == 'fresh' || n['status'] == 'pinned' || n['status'] == 'source';
  List<Json> of(Set<String> kinds) => nodes.where((n) => kinds.contains(n['kind'])).toList();
  String agg(List<Json> ns) {
    if (ns.isEmpty) return 'todo';
    if (ns.every(ok)) return 'done';
    return ns.any(ok) || ns.any((n) => n['status'] == 'stale') ? 'stale' : 'todo';
  }
  switch (s) {
    case StepId.script:
      return nodes.any((n) => n['kind'] == 'script' && n['status'] == 'source') ? 'done' : 'todo';
    case StepId.voice:
      return agg(of({'voice', 'mix'}));
    case StepId.pictures:
      return agg(of({'visual'}));
    case StepId.video:
      return agg(of({'compose', 'render'}));
    case StepId.publish:
      final qaOk = qa != null && !((qa['checks'] as List).cast<Json>().any((c) => c['level'] == 'fail'));
      return agg(of({'qa', 'meta'})) == 'done' && qaOk ? 'done' : (agg(of({'qa', 'meta'})) == 'done' ? 'stale' : 'todo');
  }
}

class ProjectScreen extends StatefulWidget {
  const ProjectScreen({super.key});
  @override
  State<ProjectScreen> createState() => _ProjectScreenState();
}

class _ProjectScreenState extends State<ProjectScreen> {
  StepId step = StepId.script;
  bool _picked = false;
  String? _dismissedJobId;

  @override
  void dispose() {
    // leave state clean for the next project
    super.dispose();
  }

  void go(StepId s) => setState(() { step = s; _picked = true; });

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    final wide = MediaQuery.of(context).size.width >= 900;
    final qa = p?['qa'] as Json?;
    final statuses = {for (final id in StepId.values) id: stepStatus(s.nodes, qa, id)};

    // Land on the first unfinished step the first time the project loads.
    if (p != null && !_picked) {
      final next = StepId.values.firstWhere((id) => statuses[id] != 'done', orElse: () => StepId.publish);
      WidgetsBinding.instance.addPostFrameCallback((_) { if (mounted && !_picked) setState(() { step = next; _picked = true; }); });
    }

    final showJobBar = s.job != null && (s.busy || (s.job!['state'] == 'error' && s.job!['id'] != _dismissedJobId));
    final body = p == null
        ? const Center(child: CircularProgressIndicator())
        : Column(children: [
            if (showJobBar)
              _JobBar(
                job: s.job!,
                onDismiss: s.busy ? null : () => setState(() => _dismissedJobId = '${s.job!['id'] ?? ''}'),
              ),
            Expanded(child: IndexedStack(index: step.index, children: [
              ScriptStep(go: go),
              VoiceStep(go: go),
              PicturesStep(go: go),
              VideoStep(go: go),
              PublishStep(go: go),
            ])),
            StepFooter(step: step, go: go),
          ]);

    final title = '${p?['title'] ?? p?['brief']?['topic'] ?? 'Loading…'}';
    final menu = PopupMenuButton<String>(
      onSelected: (v) async {
        if (v == 'guide') { Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())); return; }
        if (v == 'delete') {
          final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
            title: const Text('Delete this short?'),
            content: const Text('The script, voice, pictures and video files for this project will be removed from the server.'),
            actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(style: FilledButton.styleFrom(backgroundColor: Palette.bad), onPressed: () => Navigator.pop(c, true), child: const Text('Delete'))],
          ));
          if (ok == true && context.mounted) {
            try {
              await s.api!.deleteProject(s.slug!);
              s.close();
              await s.refreshProjects();
              if (context.mounted) Navigator.pop(context);
            } on ApiException catch (e) {
              if (context.mounted) toast(context, e.message, error: true);
            }
          }
        }
      },
      itemBuilder: (_) => const [PopupMenuItem(value: 'guide', child: Text('Guide')), PopupMenuItem(value: 'delete', child: Text('Delete short'))],
    );

    if (wide) {
      return Scaffold(
        appBar: AppBar(
          leading: BackButton(onPressed: () { s.close(); Navigator.pop(context); s.refreshProjects(); }),
          title: Row(
            children: [
              const BrandMark(size: 26),
              const SizedBox(width: 10),
              Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800))),
            ],
          ),
          actions: [menu],
        ),
        body: Row(children: [
          SizedBox(width: 248, child: _Sidebar(step: step, statuses: statuses, onTap: go)),
          const VerticalDivider(width: 1),
          Expanded(child: body),
        ]),
      );
    }
    return PopScope(
      onPopInvokedWithResult: (_, _) { s.close(); s.refreshProjects(); },
      child: Scaffold(
        appBar: AppBar(title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)), actions: [menu]),
        body: body,
        bottomNavigationBar: NavigationBar(
          selectedIndex: step.index,
          onDestinationSelected: (i) => go(StepId.values[i]),
          destinations: [
            for (final id in StepId.values)
              NavigationDestination(
                icon: Badge(isLabelVisible: statuses[id] != 'todo', backgroundColor: statuses[id] == 'done' ? Palette.ok : Palette.warn, smallSize: 8, child: Icon(id.icon)),
                label: id.label,
              ),
          ],
        ),
      ),
    );
  }
}

class _Sidebar extends StatelessWidget {
  const _Sidebar({required this.step, required this.statuses, required this.onTap});
  final StepId step;
  final Map<StepId, String> statuses;
  final void Function(StepId) onTap;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final tk = AbyssalTokens.of(context);
    return Container(
      color: tk.isDark ? const Color(0xFF081523) : tk.trench,
      child: ListView(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 16), children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 0, 8, 12),
          child: Text('WORKBENCH', style: Theme.of(context).textTheme.labelSmall?.copyWith(letterSpacing: 1.4, fontWeight: FontWeight.w700, color: tk.seafoam)),
        ),
        for (final id in StepId.values) ...[
          Builder(builder: (context) {
            final selected = step == id;
            final st = statuses[id];
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Material(
                color: selected ? tk.teal.withValues(alpha: tk.isDark ? .42 : .14) : Colors.transparent,
                shape: RoundedRectangleBorder(
                  borderRadius: BorderRadius.circular(12),
                  side: BorderSide(color: selected ? tk.seafoam.withValues(alpha: .65) : Colors.transparent),
                ),
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => onTap(id),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 11),
                    child: Row(
                      children: [
                        AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          width: 3.5,
                          height: 22,
                          decoration: BoxDecoration(
                            color: selected ? tk.seafoam : Colors.transparent,
                            borderRadius: BorderRadius.circular(99),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Icon(id.icon, size: 20, color: selected ? tk.seafoam : cs.onSurfaceVariant),
                        const SizedBox(width: 10),
                        Text('0${id.index + 1}', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: cs.onSurfaceVariant, fontFeatures: const [FontFeature.tabularFigures()])),
                        const SizedBox(width: 6),
                        Expanded(child: Text(id.label, style: TextStyle(fontWeight: selected ? FontWeight.w800 : FontWeight.w600, color: selected ? (tk.isDark ? Colors.white : tk.fin) : cs.onSurface))),
                        switch (st) {
                          'done' => Icon(Icons.check_circle, color: tk.ok, size: 18),
                          'stale' => Icon(Icons.sync_problem, color: tk.warn, size: 18),
                          _ => Icon(Icons.radio_button_unchecked, color: cs.outline, size: 18),
                        },
                      ],
                    ),
                  ),
                ),
              ),
            );
          }),
        ],
      ]),
    );
  }
}

class _JobBar extends StatefulWidget {
  const _JobBar({required this.job, this.onDismiss});
  final Json job;
  final VoidCallback? onDismiss;

  @override
  State<_JobBar> createState() => _JobBarState();
}

class _JobBarState extends State<_JobBar> {
  bool _expanded = false;
  String? _lastJobId;

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    final job = widget.job;
    final id = '${job['id'] ?? ''}';
    final isError = job['state'] == 'error';
    if (id != _lastJobId) {
      _lastJobId = id;
      _expanded = isError;
    } else if (isError && !_expanded) {
      _expanded = true;
    }

    final log = ((job['log'] as List?) ?? []).cast<String>().where((l) => l.trim().isNotEmpty).toList();
    final err = '${job['error'] ?? ''}'.trim();
    final hasLogIssue = log.any((l) => l.startsWith('✗') || l.startsWith('!') || RegExp(r'\b(error|failed|429|quota)\b', caseSensitive: false).hasMatch(l));
    final last = log.isEmpty ? 'Starting…' : log.last.replaceAll(RegExp(r'^[▶✓!✗\s]+'), '');
    final headline = isError
        ? 'Failed (${job['stage'] ?? 'job'}) · ${err.isNotEmpty ? err : last}'
        : (hasLogIssue ? 'Recovering · $last' : 'Working · $last');
    final accent = isError ? Palette.bad : (hasLogIssue ? Palette.warn : tk.seafoam);

    return Container(
      decoration: BoxDecoration(
        color: isError
            ? Palette.bad.withValues(alpha: tk.isDark ? .18 : .10)
            : (hasLogIssue ? Palette.warn.withValues(alpha: tk.isDark ? .16 : .10) : tk.teal.withValues(alpha: tk.isDark ? .35 : .14)),
        border: Border(bottom: BorderSide(color: accent.withValues(alpha: .5))),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!isError) LinearProgressIndicator(minHeight: 3, color: accent),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            child: Row(
              children: [
                Icon(isError ? Icons.error_outline : (hasLogIssue ? Icons.warning_amber_rounded : Icons.autorenew), size: 16, color: accent),
                const SizedBox(width: 8),
                Expanded(
                  child: SelectableText(
                    headline,
                    maxLines: isError ? 2 : 1,
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: isError ? Palette.bad : (hasLogIssue ? Palette.warn : null)),
                  ),
                ),
                TextButton.icon(
                  style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                  onPressed: () => setState(() => _expanded = !_expanded),
                  icon: Icon(_expanded ? Icons.expand_less : Icons.terminal, size: 16),
                  label: Text(_expanded ? 'Hide logs' : 'Logs'),
                ),
                if (widget.onDismiss != null)
                  IconButton(
                    tooltip: 'Dismiss',
                    iconSize: 18,
                    onPressed: widget.onDismiss,
                    icon: const Icon(Icons.close),
                  ),
              ],
            ),
          ),
          if (_expanded)
            Padding(
              padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
              child: LogPanel(
                log,
                height: 150,
                error: isError ? err : null,
                onDismiss: widget.onDismiss,
              ),
            ),
        ],
      ),
    );
  }
}

/// The guide: one sentence on what to do next and one button to do it.
class NextUp extends StatelessWidget {
  const NextUp({super.key, required this.go});
  final void Function(StepId) go;
  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project!;
    final t = Theme.of(context);
    final qa = p['qa'] as Json?;
    final fails = qa == null ? 0 : (qa['checks'] as List).cast<Json>().where((c) => c['level'] == 'fail').length;
    final stale = ((s.plan['stale'] as List?) ?? []).length;
    final hasScript = p['hasScript'] == true;

    String title, body, cta;
    VoidCallback? act;
    IconData icon = Icons.flag_outlined;
    Color color = t.colorScheme.primary;
    if (s.busy) {
      title = 'Working…'; body = 'You can keep reading — the studio will update when it finishes.'; cta = ''; act = null; icon = Icons.autorenew;
    } else if (!hasScript) {
      title = 'Next: write the script'; body = 'The AI writes a hook, scenes and narration for your topic. You can edit every word afterwards.'; cta = 'Write my script';
      act = () => runStage(context, 'script'); icon = Icons.auto_awesome;
    } else if (stale > 0 && p['hasVideo'] != true) {
      title = 'Next: build your video'; body = 'Voices, layout and the video render in one go. About a minute.'; cta = 'Build video'; act = () => runStage(context, 'build'); icon = Icons.movie_creation_outlined;
    } else if (stale > 0) {
      title = 'You made changes — $stale step${stale == 1 ? '' : 's'} to rebuild'; body = 'Only what your edit touched will run again. The rest is reused.'; cta = 'Rebuild now'; act = () => runStage(context, 'build'); icon = Icons.sync; color = Palette.warn;
    } else if (fails > 0) {
      title = '$fails thing${fails == 1 ? '' : 's'} to fix before posting'; body = 'Each issue links to the exact line to change.'; cta = 'Review issues'; act = () => go(StepId.publish); icon = Icons.flag; color = Palette.bad;
    } else {
      title = 'Ready to post'; body = 'Watch it once, then copy the title, description and pinned comment.'; cta = 'Open publish kit'; act = () => go(StepId.publish); icon = Icons.check_circle; color = Palette.ok;
    }
    final text = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(title, style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 2),
      Text(body, style: t.textTheme.bodySmall),
      if (stale > 0 && hasScript && !s.busy)
        TextButton.icon(
          style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 32), alignment: Alignment.centerLeft),
          onPressed: () => showSheet(context, (_) => const WhySheet()),
          icon: const Icon(Icons.account_tree_outlined, size: 16),
          label: const Text('Why?'),
        ),
    ]);
    return Card(
      color: color.withValues(alpha: .10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: color.withValues(alpha: .42)),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: LayoutBuilder(builder: (context, box) {
          final narrow = box.maxWidth < 520;
          final button = act == null ? null : FilledButton(onPressed: act, child: Text(cta));
          if (narrow) {
            return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, color: color), const SizedBox(width: 12), Expanded(child: text)]),
              if (button != null) ...[const SizedBox(height: 12), button],
            ]);
          }
          return Row(children: [
            Icon(icon, color: color),
            const SizedBox(width: 14),
            Expanded(child: text),
            if (button != null) ...[const SizedBox(width: 12), button],
          ]);
        }),
      ),
    );
  }
}
