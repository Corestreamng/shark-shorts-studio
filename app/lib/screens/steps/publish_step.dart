import 'package:flutter/material.dart';
import 'package:file_picker/file_picker.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../../widgets/video_opener.dart';
import '../../api.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../sheets.dart';
import 'video_step.dart';

class PublishStep extends StatefulWidget {
  const PublishStep({super.key, required this.go});
  final void Function(StepId) go;

  @override
  State<PublishStep> createState() => _PublishStepState();
}

class _PublishStepState extends State<PublishStep> {
  Set<String> _checked = {};
  String? _loadedSlug;

  Future<void> _download(BuildContext context, String url) async {
    final opened = await openExternalUrl(url);
    if (!opened && context.mounted) {
      await copyText(context, url, 'Link copied — open in your browser to download');
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final p = Scope.of(context).project;
    if (p == null) return;
    final slug = '${p['slug'] ?? ''}';
    if (slug == _loadedSlug) return;
    _loadedSlug = slug;
    final state = p['checklistState'] as Json?;
    final completed = (state?['completed'] as List?) ?? const [];
    _checked = completed.map((e) => '$e').toSet();
  }

  Future<void> _toggleChecklistItem(String item) async {
    setState(() {
      if (_checked.contains(item)) {
        _checked.remove(item);
      } else {
        _checked.add(item);
      }
    });
    final s = Scope.read(context);
    final p = s.project;
    if (p == null) return;
    final slug = '${p['slug'] ?? s.slug ?? ''}';
    final title = '${(p['publish'] as Json?)?['title'] ?? ''}';
    if (slug.isEmpty) return;
    try {
      await s.api!.setChecklist(slug, title, _checked.toList());
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final qa = p['qa'] as Json?;
    final kit = p['publish'] as Json?;
    final checks = ((qa?['checks'] as List?) ?? []).cast<Json>();
    final issues = checks.where((c) => c['level'] != 'pass').toList()
      ..sort((a, b) => (a['level'] == 'fail' ? 0 : 1).compareTo(b['level'] == 'fail' ? 0 : 1));
    final passed = checks.where((c) => c['level'] == 'pass').toList();
    final upToDate = ((s.plan['stale'] as List?) ?? []).isEmpty;

    final List<Widget> columnChildren = [];

    columnChildren.add(StepGuide(step: StepId.publish, go: widget.go));
    columnChildren.add(const SizedBox(height: 14));

    if (p['hasVideo'] == true) {
      final outputs = (p['outputs'] as Json?) ?? const {};
      final hasSilent = outputs['silent'] != null;
      final hasAudio = outputs['audio'] != null;
      final hasSrt = p['srt'] != null;
      columnChildren.add(Section(
        title: 'Your finished short',
        help: 'Watch it once before you post, then copy the title, description, sources and exports below.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 280),
              child: ClipPlayer(key: ValueKey('publish-${s.slug}-${s.mediaVersion}'), url: s.api!.videoUrl(s.slug!, s.mediaVersion)),
            ),
          ),
          const SizedBox(height: 12),
          Wrap(spacing: 8, runSpacing: 8, children: [
            FilledButton.tonalIcon(
              onPressed: () => _download(context, s.api!.videoUrl(s.slug!, s.mediaVersion)),
              icon: const Icon(Icons.download_outlined, size: 18),
              label: const Text('Video (.mp4)'),
            ),
            if (hasSilent)
              OutlinedButton.icon(
                onPressed: () => _download(context, s.api!.silentVideoUrl(s.slug!, s.mediaVersion)),
                icon: const Icon(Icons.volume_off_outlined, size: 18),
                label: const Text('Silent (.mp4)'),
              ),
            if (hasAudio)
              OutlinedButton.icon(
                onPressed: () => _download(context, s.api!.audioOnlyUrl(s.slug!, s.mediaVersion)),
                icon: const Icon(Icons.audiotrack_outlined, size: 18),
                label: const Text('Audio only (.m4a)'),
              ),
            if (hasSrt)
              OutlinedButton.icon(
                onPressed: () => _download(context, s.api!.srtUrl(s.slug!, s.mediaVersion)),
                icon: const Icon(Icons.closed_caption_outlined, size: 18),
                label: const Text('Captions (.srt)'),
              ),
          ]),
          if (!hasSilent || !hasAudio || !hasSrt)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'Make the video again to create missing silent, audio-only, or captions (.srt) files.',
                style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
              ),
            ),
        ]),
      ));
      columnChildren.add(const SizedBox(height: 12));
    }

    if (qa == null) {
      columnChildren.add(const Section(
        title: 'Quality check',
        help: 'Make the video first. Then the studio checks the opening line, pacing, loudness and every scene.',
        child: SizedBox.shrink(),
      ));
    } else {
      columnChildren.add(Section(
        title: 'Quality check',
        help: !upToDate ? 'This check is for an older version of the video. Make the video again to refresh it.' : 'Each issue points at the exact line to change. "Fix with AI" proposes an edit you review first.',
        trailing: issues.isEmpty ? const Pill('all clear', color: Palette.ok, icon: Icons.check) : Pill('${issues.length} to look at', color: issues.any((c) => c['level'] == 'fail') ? Palette.bad : Palette.warn),
        child: Column(children: [
          for (final c in issues) _Issue(c: c, go: widget.go, stale: !upToDate),
          if (passed.isNotEmpty) Theme(
            data: t.copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: Text('${passed.length} checks passed', style: t.textTheme.bodyMedium),
              children: [for (final c in passed) ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: const Icon(Icons.check_circle, color: Palette.ok, size: 18), title: Text('${c['detail']}'))],
            ),
          ),
        ]),
      ));
    }

    if (qa != null && s.proMode) {
      columnChildren.add(const SizedBox(height: 12));
      columnChildren.add(const _BenchmarkCard());
    }

    if (kit != null) {
      columnChildren.add(const SizedBox(height: 12));
      final items = ((kit['checklist'] as List?) ?? const []).cast<String>();
      final doneCount = items.where(_checked.contains).length;
      final sources = ((kit['sources'] as List?) ?? const []).map((e) => '$e').where((e) => e.isNotEmpty).toList();

      final fullPost = [
        '${kit['title'] ?? ''}',
        '',
        '${kit['description'] ?? ''}',
        if (sources.isNotEmpty) ...[
          '',
          'Sources:',
          for (final src in sources) '- $src',
        ],
      ].join('\n').trim();

      columnChildren.add(Section(
        title: 'Publish kit',
        help: 'Copy these into YouTube Shorts, TikTok or Reels.',
        trailing: Pill('$doneCount / ${items.length} done', color: items.isNotEmpty && doneCount == items.length ? Palette.ok : t.colorScheme.secondary),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: FilledButton.tonalIcon(
              onPressed: () => copyText(context, fullPost, 'Full post copied'),
              icon: const Icon(Icons.content_copy, size: 18),
              label: const Text('Copy full post (title + description + sources)'),
            ),
          ),
          _Copy('Title', '${kit['title']}'),
          _Copy('Description', '${kit['description']}'),
          _Copy('Pinned comment', '${kit['pinnedComment']}'),
          if (sources.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text('Sources (${sources.length})', style: t.textTheme.titleSmall),
            const SizedBox(height: 6),
            for (final src in sources) _Copy('Source', src),
          ] else
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Text('No verified source URLs recorded for this short.', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            ),
          if (kit['altOrSyntheticDisclosureRequired'] == true) Container(
            margin: const EdgeInsets.only(top: 4, bottom: 8),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: Palette.warn.withValues(alpha: .12), borderRadius: BorderRadius.circular(12)),
            child: const Row(children: [Icon(Icons.info_outline, color: Palette.warn), SizedBox(width: 10), Expanded(child: Text('This video uses realistic AI visuals. Turn ON the "altered or synthetic content" label when you upload.'))]),
          ),
          Text('Before you post', style: t.textTheme.titleSmall),
          const SizedBox(height: 4),
          for (final c in items)
            CheckboxListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              controlAffinity: ListTileControlAffinity.leading,
              value: _checked.contains(c),
              title: Text(c, style: _checked.contains(c) ? TextStyle(decoration: TextDecoration.lineThrough, color: t.colorScheme.onSurfaceVariant) : null),
              onChanged: (_) => _toggleChecklistItem(c),
            ),
        ]),
      ));
    }

    return ListView(
      padding: const EdgeInsets.only(bottom: 40),
      children: [
        Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: columnChildren)),
      ],
    );
  }
}

class _Issue extends StatelessWidget {
  const _Issue({required this.c, required this.go, this.stale = false});
  final Json c;
  final void Function(StepId) go;
  final bool stale;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = Scope.read(context);
    final fail = c['level'] == 'fail';
    final color = fail ? Palette.bad : Palette.warn;
    final target = c['target'] as Json?;
    final field = target?['field'] as String?;
    final scenes = ((target?['scenes'] as List?) ?? []).cast<String>();
    final fix = c['fix'] as String?;
    final name = '${c['name']}';

    final actions = <Widget>[];
    if (name == 'mock-script') {
      actions.add(FilledButton.tonal(onPressed: () => runStage(context, 'script'), child: const Text('Write a real script')));
    } else if (field == 'pipeline') {
      actions.add(FilledButton.tonal(onPressed: s.busy ? null : () => runStage(context, 'build'), child: const Text('Make it again')));
    } else {
      if (fix != null) {
        actions.add(FilledButton.tonal(
          onPressed: stale ? null : () => showSheet(context, (_) => ReviseSheet(scenes: scenes, initial: fix, allowGlobal: true, title: 'Fix: $name')),
          child: Row(mainAxisSize: MainAxisSize.min, children: [const Icon(Icons.auto_fix_high, size: 16), const SizedBox(width: 6), Text(stale ? 'Make it again first' : 'Fix with AI')]),
        ));
      }
      actions.add(TextButton(
        onPressed: () => go(switch (field) { 'voice' => StepId.voice, 'visual' => StepId.pictures, _ => StepId.script }),
        child: Text(switch (field) { 'voice' => 'Open voice', 'visual' => 'Open pictures', _ => scenes.isEmpty ? 'Open script' : 'Go to scene ${scenes.first}' }),
      ));
    }
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: color.withValues(alpha: .08), border: Border.all(color: color.withValues(alpha: .35)), borderRadius: BorderRadius.circular(14)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(fail ? Icons.error : Icons.warning_amber, color: color, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(_title(name), style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700)),
            Text('${c['detail']}', style: t.textTheme.bodyMedium),
          ])),
        ]),
        const SizedBox(height: 8),
        Wrap(spacing: 8, children: actions),
      ]),
    );
  }

  String _title(String n) => switch (n) {
        'hook-length' => 'Hook is too long',
        'hook-first' => 'Scene 1 should open with the hook',
        'no-generic-opener' => 'Generic opener',
        'scene-pacing' => 'Scenes are wordy',
        'scene-count' => 'Too few scenes',
        'motion-variety' => 'Camera motion is repetitive',
        'cta-not-begging' => 'Call to action asks for a like',
        'mock-script' => 'This is a placeholder script',
        'duration-range' => 'Length is off target',
        'hook-timing' => 'Hook takes too long',
        'visual-change-rate' => 'A picture stays up too long',
        'audio-matches-script' => 'Voice is out of sync with the script',
        'video-up-to-date' => 'Video is out of date',
        'file-exists' => 'No video yet',
        'resolution' => 'Wrong video size',
        'duration-matches' => 'Video length mismatch',
        'under-60s' => 'Over 60 seconds',
        'has-audio' => 'No audio',
        'loudness' => 'Loudness is off',
        'file-size' => 'Large file',
        'scene-frames' => 'A scene came out black',
        'first-frame' => 'First frame is black',
        'placeholder-art' => 'Some scenes still need real pictures',
        _ => n,
      };
}

class _Copy extends StatelessWidget {
  const _Copy(this.label, this.text);
  final String label, text;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Container(
        padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
        decoration: BoxDecoration(border: Border.all(color: t.colorScheme.outlineVariant), borderRadius: BorderRadius.circular(12)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: t.textTheme.labelMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            const SizedBox(height: 2),
            SelectableText(text),
          ])),
          IconButton(tooltip: 'Copy', onPressed: () => copyText(context, text, '$label copied'), icon: const Icon(Icons.copy_outlined, size: 20)),
        ]),
      ),
    );
  }
}

class _BenchmarkCard extends StatelessWidget {
  const _BenchmarkCard();

  Future<void> pick(BuildContext context) async {
    final s = Scope.read(context);
    final f = await FilePicker.pickFile(type: FileType.custom, allowedExtensions: ['mp4', 'mov', 'webm']);
    if (f == null) return;
    final ext = (f.extension ?? 'mp4').toLowerCase();
    try {
      await s.api!.uploadReference(s.slug!, await f.readAsBytes(), ext == 'mov' ? 'video/quicktime' : 'video/$ext');
      await s.reload();
      if (context.mounted) await runStage(context, 'benchmark');
    } on ApiException catch (e) {
      if (context.mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    final b = s.project?['benchmark'] as Json?;
    final has = s.project?['hasReference'] == true;
    Widget row(String label, Json m) => Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(children: [
        SizedBox(width: 90, child: Text(label, style: t.textTheme.labelLarge)),
        Expanded(child: Text('${m['shots']} shots · ${m['avgShot']}s each · ${m['duration']}s total${m['lufs'] != null ? ' · ${m['lufs']} LUFS' : ''}', style: t.textTheme.bodySmall)),
      ]),
    );
    return Section(
      title: 'Pacing benchmark',
      help: 'Optional. Add a short you admire and see how your cut rate and length compare. Only the rhythm is measured; none of its content is used.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (b != null) ...[
          row('Reference', b['reference'] as Json),
          row('Yours', b['ours'] as Json),
          const SizedBox(height: 6),
          for (final a in (b['advice'] as List).cast<String>()) Padding(padding: const EdgeInsets.only(bottom: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.tips_and_updates_outlined, size: 18, color: Palette.warn), const SizedBox(width: 8), Expanded(child: Text(a))])),
          const SizedBox(height: 8),
        ],
        Wrap(spacing: 10, runSpacing: 10, children: [
          OutlinedButton.icon(onPressed: s.busy ? null : () => pick(context), icon: const Icon(Icons.upload_file), label: Text(has ? 'Replace reference video' : 'Add reference video')),
          if (has) FilledButton.tonalIcon(onPressed: s.busy ? null : () => runStage(context, 'benchmark'), icon: const Icon(Icons.speed), label: const Text('Compare')),
          if (has)
            TextButton(
              onPressed: s.busy ? null : () async {
                final ok = await showDialog<bool>(
                  context: context,
                  builder: (d) => AlertDialog(
                    title: const Text('Remove reference video?'),
                    content: const Text('This deletes the pacing benchmark video and comparison result for this short.'),
                    actions: [
                      TextButton(onPressed: () => Navigator.pop(d, false), child: const Text('Cancel')),
                      FilledButton(onPressed: () => Navigator.pop(d, true), child: const Text('Remove')),
                    ],
                  ),
                );
                if (ok != true) return;
                try {
                  await s.api!.removeReference(s.slug!);
                  await s.reload();
                } on ApiException catch (e) {
                  if (context.mounted) toast(context, e.message, error: true);
                }
              },
              child: const Text('Remove'),
            ),
        ]),
      ]),
    );
  }
}