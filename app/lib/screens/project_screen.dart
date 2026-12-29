import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'create_short_page.dart';
import 'editor_screen.dart';
import 'guide_screen.dart';
import '../saas/help.dart';
import '../saas/plan_screen.dart';
import '../api.dart';
import '../main.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets/common.dart';
import '../widgets/job_card.dart' show jobStageLabel;
import 'so_far.dart';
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
      final checks = ((qa?['checks'] as List?) ?? const []).cast<Json>();
      final qaOk = qa != null && !checks.any((c) => c['level'] == 'fail');
      final hasWarn = checks.any((c) => c['level'] == 'warn');
      return agg(of({'qa', 'meta'})) == 'done' && qaOk ? (hasWarn ? 'warn' : 'done') : (agg(of({'qa', 'meta'})) == 'done' ? 'stale' : 'todo');
  }
}

/// From this width the preview sits beside the step.
const kPreviewBeside = 1100.0;

class ProjectScreen extends StatefulWidget {
  const ProjectScreen({super.key});
  @override
  State<ProjectScreen> createState() => _ProjectScreenState();
}

class _ProjectScreenState extends State<ProjectScreen> {
  StepId step = StepId.script;
  bool _picked = false;
  String? _dismissedJobId;
  String? _making;

  /// When a video finishes while this page is open, say so and show it.
  void _announce(Json? job) {
    final id = '${job?['id'] ?? ''}';
    if (job?['state'] == 'running' && (job?['stage'] == 'build' || job?['stage'] == 'render')) {
      _making = id;
    } else if (_making == id && job?['state'] == 'done') {
      _making = null;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        go(StepId.video);
        toast(context, 'Your video is ready. Watch it here, then save or share it.');
      });
    }
  }

  @override
  void dispose() {
    // leave state clean for the next project
    super.dispose();
  }

  void go(StepId s) => setState(() { step = s; _picked = true; });

  bool _leaving = false;

  /// Back to the list of videos, asking first when the script has unsaved typing.
  Future<void> _leave(AppState s) async {
    if (_leaving) return;
    _leaving = true;
    if (s.hasEdits?.call() ?? false) {
      final choice = await showDialog<String>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Save your script edits?'),
          content: const Text('You changed the script and have not saved yet.'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c), child: const Text('Stay')),
            TextButton(onPressed: () => Navigator.pop(c, 'discard'), child: const Text('Discard')),
            FilledButton(onPressed: () => Navigator.pop(c, 'save'), child: const Text('Save')),
          ],
        ),
      );
      if (choice == null || (choice == 'save' && !await s.saveEdits!())) {
        _leaving = false;
        return;
      }
    }
    if (!mounted) return;
    s.hasEdits = null;
    Navigator.pop(context);
    s.close();
    s.refreshProjects();
  }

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

    _announce(s.job);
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
            // What has been made so far, always in reach: beside the step when there is room, else here.
            if (MediaQuery.sizeOf(context).width < kPreviewBeside) SoFarStrip(step: step, go: go),
            StepFooter(step: step, go: go),
          ]);

    final title = '${p?['title'] ?? p?['brief']?['topic'] ?? 'Loading…'}';
    final menu = PopupMenuButton<String>(
      onSelected: (v) async {
        if (v == 'mode') { s.setProMode(!s.proMode); return; }
        if (v == 'support') { await contactSupport(context, slug: s.slug ?? ''); return; }
        if (v == 'guide') { Navigator.push(context, MaterialPageRoute(builder: (_) => const GuideScreen())); return; }
        if (v == 'delete') {
          final ok = await showDialog<bool>(context: context, builder: (c) => AlertDialog(
            title: const Text('Delete this video?'),
            content: const Text('The script, voice, pictures and video files for this video will be removed for good.'),
            actions: [TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Cancel')), FilledButton(style: FilledButton.styleFrom(backgroundColor: Palette.bad), onPressed: () => Navigator.pop(c, true), child: const Text('Delete'))],
          ));
          if (ok == true && context.mounted) {
            try {
              await s.api!.deleteProject(s.slug!);
              s.hasEdits = null;
              s.close();
              await s.refreshProjects();
              if (context.mounted) Navigator.pop(context);
            } on ApiException catch (e) {
              if (context.mounted) toast(context, e.message, error: true);
            }
          }
        }
      },
      itemBuilder: (_) => [PopupMenuItem(value: 'mode', child: Text(s.proMode ? 'Switch to Simple view' : 'Switch to Pro view')), const PopupMenuItem(value: 'guide', child: Text('Guide')), if (s.isSaas) const PopupMenuItem(value: 'support', child: Text('Contact support')), const PopupMenuItem(value: 'delete', child: Text('Delete video'))],
    );

    Future<void> openEditor() async {
      try {
        await s.flushEdits();
      } on ApiException catch (e) {
        if (context.mounted) toast(context, e.message, error: true);
        return;
      }
      if (context.mounted) await Navigator.push(context, MaterialPageRoute<void>(builder: (_) => const EditorScreen()));
    }

    final hasScript = p?['script'] != null;
    if (wide) {
      return CallbackShortcuts(
        bindings: {
          for (final id in StepId.values)
            SingleActivator(
              [LogicalKeyboardKey.digit1, LogicalKeyboardKey.digit2, LogicalKeyboardKey.digit3, LogicalKeyboardKey.digit4, LogicalKeyboardKey.digit5][id.index],
              control: true,
            ): () => go(id),
        },
        child: Focus(
          autofocus: true,
          child: Scaffold(
            appBar: AppBar(
              leading: BackButton(onPressed: () => _leave(s)),
              title: Row(
                children: [
                  const BrandMark(size: 26),
                  const SizedBox(width: 10),
                  Expanded(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800))),
                ],
              ),
              actions: [
                if (hasScript) Padding(padding: const EdgeInsets.only(right: 8), child: FilledButton.tonalIcon(onPressed: openEditor, icon: const Icon(Icons.movie_edit), label: const Text('Editor'))),
                menu,
              ],
            ),
            body: Row(children: [
              SizedBox(width: 248, child: _Sidebar(step: step, statuses: statuses, onTap: go)),
              const VerticalDivider(width: 1),
              Expanded(child: body),
              if (p != null && MediaQuery.sizeOf(context).width >= kPreviewBeside) ...[
                const VerticalDivider(width: 1),
                SizedBox(width: 300, child: SingleChildScrollView(padding: const EdgeInsets.all(16), child: SoFar(step: step, go: go))),
              ],
            ]),
          ),
        ),
      );
    }
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) { if (!didPop) _leave(s); },
      child: Scaffold(
        appBar: AppBar(title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w800)), actions: [if (hasScript) IconButton(tooltip: 'Editor', onPressed: openEditor, icon: const Icon(Icons.movie_edit)), menu]),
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
          child: Text('Steps', style: Theme.of(context).textTheme.labelSmall?.copyWith(letterSpacing: 1.4, fontWeight: FontWeight.w700, color: tk.seafoam)),
        ),
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Material(
            color: Colors.transparent,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(12),
              side: BorderSide(color: cs.outlineVariant.withValues(alpha: .6)),
            ),
            child: InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: () {
                final s = Scope.read(context);
                final p = s.project;
                Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => CreateShortPage(
                      editSlug: s.slug,
                      initialBrief: p?['brief'] as Json?,
                      initialStyle: p?['style'] as String?,
                      initialFormat: formatIdOf(p?['format']),
                    ),
                  ),
                );
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
                child: Row(children: [
                  Icon(Icons.tune, size: 18, color: cs.onSurfaceVariant),
                  const SizedBox(width: 10),
                  Text('00', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: cs.onSurfaceVariant, fontFeatures: const [FontFeature.tabularFigures()])),
                  const SizedBox(width: 6),
                  const Expanded(child: Text('Idea and look', style: TextStyle(fontWeight: FontWeight.w600))),
                  Icon(Icons.edit_outlined, size: 15, color: cs.outline),
                ]),
              ),
            ),
          ),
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
                          'warn' => Icon(Icons.warning_amber_rounded, color: tk.warn, size: 18),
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
  int _elapsedSec = 0;
  Timer? _tick;

  void _syncTimer(String id, bool running) {
    if (running && _tick == null) {
      _elapsedSec = 0;
      _tick = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() => _elapsedSec++);
      });
    } else if (!running && _tick != null) {
      _tick?.cancel();
      _tick = null;
    }
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  /// Hosted service (Simple and Pro): plain progress, reason and next step without raw engine logs.
  /// Full logs stay in self-host and the hosted Admin panel.
  bool get _calm => Scope.read(context).isSaas;

  /// Where it stands, how long is left when we have something to base that on, and that waiting here is optional.
  String _waitText(Json job) {
    final left = (job['secondsLeft'] as num?)?.toDouble(), ahead = (job['ahead'] as num?)?.toInt() ?? 0;
    final email = (Scope.read(context).account?['notify'] as Map?)?['video'] == true;
    final makes = job['stage'] == 'build' || job['stage'] == 'render';
    return [
      if (job['waiting'] == true) ahead > 0 ? 'Waiting in line, $ahead ahead of you.' : 'Starting shortly.',
      if (left != null && left > 0) 'About ${(left / 60).ceil()} min left.',
      makes && email ? 'You can close this page. We email you when it is ready.' : 'You can close this page. The work carries on.',
    ].join(' ');
  }

  String _fmtElapsed() {
    final m = _elapsedSec ~/ 60;
    final s = _elapsedSec % 60;
    return '$m:${s.toString().padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) {
    final tk = AbyssalTokens.of(context);
    final job = widget.job;
    final id = '${job['id'] ?? ''}';
    final isError = job['state'] == 'error';
    final isRunning = job['state'] == 'running';
    if (id != _lastJobId) {
      _lastJobId = id;
      _expanded = isError && !_calm;
      _elapsedSec = 0;
    } else if (isError && !_expanded && !_calm) {
      _expanded = true;
    }
    _syncTimer(id, isRunning);

    final log = ((job['log'] as List?) ?? []).cast<String>().where((l) => l.trim().isNotEmpty).toList();
    final err = '${job['error'] ?? ''}'.trim();
    final stage = '${job['stage'] ?? 'build'}';
    final stageLabel = ('${job['stageLabel'] ?? ''}').trim().isNotEmpty ? '${job['stageLabel']}' : jobStageLabel(stage);
    final videoTitle = Scope.read(context).jobTitle(job);
    final hasLogIssue = log.any((l) => l.startsWith('✗') || l.startsWith('!') || RegExp(r'\b(error|failed|429|quota)\b', caseSensitive: false).hasMatch(l));
    final last = log.isEmpty ? 'Starting…' : log.last.replaceAll(RegExp(r'^[▶✓!✗\s]+'), '');
    final headline = isError && _calm
        ? '$stageLabel stopped · ${err.isNotEmpty ? err : 'Try again, or contact support.'}'
        : isError
        ? 'Failed ($stageLabel) · ${err.isNotEmpty ? err : last}'
        : (hasLogIssue ? 'Recovering · $stageLabel · $last' : '$stageLabel${isRunning ? ' (${_fmtElapsed()})' : ''} · $last');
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
                    maxLines: isError ? (_calm ? 5 : 2) : 1,
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13, color: isError ? Palette.bad : (hasLogIssue ? Palette.warn : null)),
                  ),
                ),
                if (isRunning)
                  TextButton.icon(
                    style: TextButton.styleFrom(visualDensity: VisualDensity.compact, foregroundColor: Palette.bad),
                    onPressed: () async {
                      try {
                        await Scope.read(context).cancelJob();
                      } on ApiException catch (e) {
                        if (context.mounted) toast(context, e.message, error: true);
                      }
                    },
                    icon: const Icon(Icons.stop_circle_outlined, size: 16),
                    label: const Text('Cancel'),
                  ),
                if (isError && err.startsWith('Your AI account'))
                  FilledButton.tonal(onPressed: () => openPlan(context), child: const Text('Fix my key')),
                if (isError && !err.startsWith('Your AI account') && '${job['slug'] ?? ''}'.isNotEmpty)
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                    onPressed: () async {
                      try {
                        await Scope.read(context).retryJob('${job['slug']}', stage);
                      } on ApiException catch (e) {
                        if (context.mounted) toast(context, e.message, error: true);
                      }
                    },
                    icon: const Icon(Icons.refresh, size: 16),
                    label: const Text('Try again'),
                  ),
                if (isError && Scope.read(context).isSaas)
                  TextButton(onPressed: () => contactSupport(context, slug: Scope.read(context).slug ?? ''), child: const Text('Get help')),
                if (!_calm) TextButton.icon(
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
          if (isRunning && Scope.read(context).isSaas)
            Padding(
              padding: const EdgeInsets.fromLTRB(38, 0, 14, 8),
              child: Text('$videoTitle · ${_waitText(job)}', style: Theme.of(context).textTheme.bodySmall),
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
