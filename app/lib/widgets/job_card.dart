import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import '../theme.dart';
import 'common.dart';

/// Plain, customer-friendly label for a job stage (never exposes internal ids).
String jobStageLabel(String stage) => switch (stage) {
      'build' || 'render' => 'Making your video',
      'draft' => 'Making a quick preview',
      'script' => 'Writing your script',
      'review' => 'Checking facts and flow',
      'polish' => 'Improving your script',
      'variants' => 'Writing hook ideas',
      'compare' => 'Comparing options',
      'voice' => 'Recording narration',
      'visuals' => 'Drawing your scenes',
      'stills' => 'Preparing scene pictures',
      'compose' => 'Putting scenes and voice together',
      'look' => 'Checking how scenes look',
      'qa' => 'Running final checks',
      'meta' => 'Preparing title and description',
      'redraw' => 'Redrawing a scene',
      _ => 'Working on your video',
    };

/// Human-readable fallback when a project title is not cached locally yet.
String humanizeJobSlug(String slug) {
  final stripped = slug.replaceFirst(RegExp(r'^\d{4}-\d{2}-\d{2}-'), '').replaceAll('-', ' ').trim();
  if (stripped.isEmpty) return 'Your video';
  return stripped[0].toUpperCase() + stripped.substring(1);
}

String _formatElapsed(DateTime? startedAt) {
  if (startedAt == null) return '';
  final diff = DateTime.now().toUtc().difference(startedAt.toUtc());
  if (diff.isNegative) return '0:00';
  final m = diff.inMinutes;
  final s = diff.inSeconds % 60;
  return '$m:${s.toString().padLeft(2, '0')}';
}

/// Shows a user's active job (plus collapsible recent jobs) on the home screen with clear controls.
class JobsStrip extends StatefulWidget {
  const JobsStrip({
    super.key,
    required this.jobs,
    required this.titleOf,
    required this.onOpen,
    required this.onCancel,
    required this.onRetry,
    this.onFixKey,
    this.onHelp,
    this.onDismiss,
  });

  final List<Json> jobs;
  final String Function(Json job) titleOf;
  final void Function(String slug) onOpen;
  final Future<void> Function(String slug, bool waiting) onCancel;
  final Future<void> Function(String slug, String stage) onRetry;
  final VoidCallback? onFixKey;
  final void Function(String slug)? onHelp;
  final void Function(String id)? onDismiss;

  @override
  State<JobsStrip> createState() => _JobsStripState();
}

class _JobsStripState extends State<JobsStrip> {
  bool _showAll = false;
  Timer? _tick;

  void _syncTick(bool anyRunning) {
    if (anyRunning && _tick == null) {
      _tick = Timer.periodic(const Duration(seconds: 1), (_) {
        if (mounted) setState(() {});
      });
    } else if (!anyRunning && _tick != null) {
      _tick?.cancel();
      _tick = null;
    }
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final jobs = widget.jobs;
    if (jobs.isEmpty) {
      _syncTick(false);
      return const SizedBox.shrink();
    }
    final anyRunning = jobs.any((j) => j['state'] == 'running');
    _syncTick(anyRunning);

    final primary = jobs.first;
    final rest = jobs.skip(1).toList();
    final t = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _JobCard(
          job: primary,
          title: widget.titleOf(primary),
          onOpen: () => widget.onOpen('${primary['slug'] ?? ''}'),
          onCancel: () => widget.onCancel('${primary['slug'] ?? ''}', primary['waiting'] == true),
          onRetry: () => widget.onRetry('${primary['slug'] ?? ''}', '${primary['stage'] ?? 'build'}'),
          onFixKey: widget.onFixKey,
          onHelp: widget.onHelp == null ? null : () => widget.onHelp!('${primary['slug'] ?? ''}'),
          onDismiss: widget.onDismiss == null ? null : () => widget.onDismiss!('${primary['id'] ?? ''}'),
        ),
        if (rest.isNotEmpty) ...[
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
              onPressed: () => setState(() => _showAll = !_showAll),
              icon: Icon(_showAll ? Icons.expand_less : Icons.history, size: 16),
              label: Text(_showAll ? 'Hide recent jobs' : 'Recent jobs (${rest.length})'),
            ),
          ),
          if (_showAll)
            for (final j in rest) ...[
              const SizedBox(height: 6),
              _JobCard(
                job: j,
                title: widget.titleOf(j),
                compact: true,
                onOpen: () => widget.onOpen('${j['slug'] ?? ''}'),
                onCancel: () => widget.onCancel('${j['slug'] ?? ''}', j['waiting'] == true),
                onRetry: () => widget.onRetry('${j['slug'] ?? ''}', '${j['stage'] ?? 'build'}'),
                onFixKey: widget.onFixKey,
                onHelp: widget.onHelp == null ? null : () => widget.onHelp!('${j['slug'] ?? ''}'),
                onDismiss: widget.onDismiss == null ? null : () => widget.onDismiss!('${j['id'] ?? ''}'),
              ),
            ],
        ],
        if (anyRunning)
          Padding(
            padding: const EdgeInsets.only(top: 4, left: 4),
            child: Text(
              'You can close the app or edit other videos while this runs.',
              style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
            ),
          ),
      ],
    );
  }
}

class _JobCard extends StatelessWidget {
  const _JobCard({
    required this.job,
    required this.title,
    required this.onOpen,
    required this.onCancel,
    required this.onRetry,
    this.onFixKey,
    this.onHelp,
    this.onDismiss,
    this.compact = false,
  });

  final Json job;
  final String title;
  final VoidCallback onOpen;
  final Future<void> Function() onCancel;
  final Future<void> Function() onRetry;
  final VoidCallback? onFixKey;
  final VoidCallback? onHelp;
  final VoidCallback? onDismiss;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    final state = '${job['state'] ?? ''}';
    final waiting = job['waiting'] == true;
    final running = state == 'running';
    final isError = state == 'error';
    final isDone = state == 'done';
    final stage = '${job['stage'] ?? 'build'}';
    final stageLabel = ('${job['stageLabel'] ?? ''}').trim().isNotEmpty ? '${job['stageLabel']}' : jobStageLabel(stage);
    final slug = '${job['slug'] ?? ''}';
    final log = ((job['log'] as List?) ?? const []).cast<String>().where((l) => l.trim().isNotEmpty).toList();
    final err = '${job['error'] ?? ''}'.trim();
    final startedAt = DateTime.tryParse('${job['startedAt'] ?? ''}');
    final ahead = (job['ahead'] as num?)?.toInt() ?? 0;
    final left = (job['secondsLeft'] as num?)?.toDouble();

    final Color accent;
    final IconData icon;
    final String statusText;
    if (waiting) {
      accent = tk.warn;
      icon = Icons.schedule;
      statusText = ahead > 0 ? 'Waiting ($ahead ahead)' : 'Waiting to start';
    } else if (running) {
      accent = tk.seafoam;
      icon = Icons.autorenew;
      final el = _formatElapsed(startedAt);
      statusText = el.isNotEmpty ? 'In progress · $el' : 'In progress';
    } else if (isError) {
      accent = Palette.bad;
      icon = Icons.error_outline;
      statusText = 'Needs attention';
    } else {
      accent = Palette.ok;
      icon = Icons.check_circle_outline;
      statusText = 'Ready';
    }

    String detail;
    if (isError) {
      detail = err.isNotEmpty ? err : 'This did not finish. Try again, or contact support.';
    } else if (waiting) {
      final eta = left != null && left > 0 ? ' About ${(left / 60).ceil()} min left.' : '';
      detail = ahead > 0 ? '$stageLabel · $ahead ahead of you.$eta' : '$stageLabel · Starting within a minute.$eta';
    } else if (running) {
      final last = log.isNotEmpty ? log.last.replaceAll(RegExp(r'^[▶✓!✗\s]+'), '') : 'Starting…';
      final eta = left != null && left > 0 ? ' · About ${(left / 60).ceil()} min left' : '';
      detail = '$stageLabel · $last$eta';
    } else {
      detail = '$stageLabel · Finished and ready to view.';
    }

    final retryable = isError && slug.isNotEmpty && stage.isNotEmpty;
    final needsKey = isError && err.startsWith('Your AI account') && onFixKey != null;

    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: accent.withValues(alpha: .45)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (running) LinearProgressIndicator(minHeight: 3, color: accent),
          Padding(
            padding: EdgeInsets.fromLTRB(14, compact ? 10 : 12, 10, compact ? 10 : 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Pill(statusText, color: accent, icon: icon),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                      ),
                    ),
                    if (!running && onDismiss != null)
                      IconButton(
                        tooltip: 'Dismiss',
                        visualDensity: VisualDensity.compact,
                        iconSize: 18,
                        onPressed: onDismiss,
                        icon: const Icon(Icons.close),
                      ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  detail,
                  maxLines: isError ? 4 : 2,
                  overflow: TextOverflow.ellipsis,
                  style: t.textTheme.bodySmall?.copyWith(color: isError ? Palette.bad : t.colorScheme.onSurfaceVariant),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    if (slug.isNotEmpty)
                      FilledButton.tonalIcon(
                        style: FilledButton.styleFrom(visualDensity: VisualDensity.compact),
                        onPressed: onOpen,
                        icon: Icon(isDone ? Icons.play_arrow_rounded : Icons.open_in_new, size: 16),
                        label: Text(isDone ? 'Watch video' : 'Open video'),
                      ),
                    if (running)
                      TextButton.icon(
                        style: TextButton.styleFrom(visualDensity: VisualDensity.compact, foregroundColor: Palette.bad),
                        onPressed: () async {
                          if (!waiting) {
                            final ok = await showDialog<bool>(
                              context: context,
                              builder: (c) => AlertDialog(
                                title: const Text('Stop this job?'),
                                content: Text('Stop "$title" ($stageLabel)? Your script and saved scenes stay safe.'),
                                actions: [
                                  TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Keep going')),
                                  FilledButton(
                                    style: FilledButton.styleFrom(backgroundColor: Palette.bad),
                                    onPressed: () => Navigator.pop(c, true),
                                    child: const Text('Stop'),
                                  ),
                                ],
                              ),
                            );
                            if (ok != true) return;
                          }
                          await onCancel();
                        },
                        icon: const Icon(Icons.stop_circle_outlined, size: 16),
                        label: Text(waiting ? 'Remove from queue' : 'Cancel'),
                      ),
                    if (needsKey)
                      FilledButton.tonalIcon(
                        style: FilledButton.styleFrom(visualDensity: VisualDensity.compact),
                        onPressed: onFixKey,
                        icon: const Icon(Icons.key_outlined, size: 16),
                        label: const Text('Fix my key'),
                      ),
                    if (retryable && !needsKey)
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                        onPressed: () => onRetry(),
                        icon: const Icon(Icons.refresh, size: 16),
                        label: const Text('Try again'),
                      ),
                    if (isError && onHelp != null)
                      TextButton(
                        style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
                        onPressed: onHelp,
                        child: const Text('Get help'),
                      ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
