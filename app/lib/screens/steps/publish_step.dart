import 'package:flutter/material.dart';
import '../../main.dart';
import '../../widgets/common.dart';
import '../../api.dart';
import '../project_screen.dart';
import '../sheets.dart';

class PublishStep extends StatelessWidget {
  const PublishStep({super.key, required this.go});
  final void Function(StepId) go;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final qa = p['qa'] as Json?;
    final kit = p['publish'] as Json?;
    final checks = ((qa?['checks'] as List?) ?? []).cast<Json>();
    final issues = checks.where((c) => c['level'] != 'pass').toList()..sort((a, b) => (a['level'] == 'fail' ? 0 : 1).compareTo(b['level'] == 'fail' ? 0 : 1));
    final passed = checks.where((c) => c['level'] == 'pass').toList();
    final upToDate = ((s.plan['stale'] as List?) ?? []).isEmpty;

    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        NextUp(go: go),
        const SizedBox(height: 14),
        if (qa == null)
          const Section(title: 'Quality check', help: 'Build the video first. The studio then checks the hook, pacing, loudness and the actual rendered frames.', child: SizedBox.shrink())
        else
          Section(
            title: 'Quality check',
            help: !upToDate ? 'This result is for the previous build — rebuild to refresh it.' : 'Each issue points at the exact line to change. “Fix with AI” proposes an edit you review first.',
            trailing: issues.isEmpty ? const Pill('all clear', color: Palette.ok, icon: Icons.check) : Pill('${issues.length} to look at', color: issues.any((c) => c['level'] == 'fail') ? Palette.bad : Palette.warn),
            child: Column(children: [
              for (final c in issues) _Issue(c: c, go: go),
              if (passed.isNotEmpty) Theme(
                data: t.copyWith(dividerColor: Colors.transparent),
                child: ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: Text('${passed.length} checks passed', style: t.textTheme.bodyMedium),
                  children: [for (final c in passed) ListTile(dense: true, contentPadding: EdgeInsets.zero, leading: const Icon(Icons.check_circle, color: Palette.ok, size: 18), title: Text('${c['detail']}'))],
                ),
              ),
            ]),
          ),
        if (kit != null) ...[
          const SizedBox(height: 12),
          Section(
            title: 'Publish kit',
            help: 'Copy these into YouTube Shorts, TikTok or Reels.',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _Copy('Title', '${kit['title']}'),
              _Copy('Description', '${kit['description']}'),
              _Copy('Pinned comment', '${kit['pinnedComment']}'),
              if (kit['altOrSyntheticDisclosureRequired'] == true) Container(
                margin: const EdgeInsets.only(top: 4, bottom: 8),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: Palette.warn.withValues(alpha: .12), borderRadius: BorderRadius.circular(12)),
                child: const Row(children: [Icon(Icons.info_outline, color: Palette.warn), SizedBox(width: 10), Expanded(child: Text('This video uses realistic AI visuals. Turn ON the “altered or synthetic content” label when you upload.'))]),
              ),
              Text('Before you post', style: t.textTheme.titleSmall),
              for (final c in (kit['checklist'] as List).cast<String>()) Padding(padding: const EdgeInsets.only(top: 6), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.check_box_outline_blank, size: 18), const SizedBox(width: 8), Expanded(child: Text(c))])),
            ]),
          ),
        ],
      ])),
    ]);
  }
}

class _Issue extends StatelessWidget {
  const _Issue({required this.c, required this.go});
  final Json c;
  final void Function(StepId) go;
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
      actions.add(FilledButton.tonal(onPressed: () => s.run('script'), child: const Text('Write a real script')));
    } else if (field == 'pipeline') {
      actions.add(FilledButton.tonal(onPressed: s.busy ? null : () => s.run('build'), child: const Text('Rebuild')));
    } else {
      if (fix != null) {
        actions.add(FilledButton.tonal(
          onPressed: () => showSheet(context, (_) => ReviseSheet(scenes: scenes, initial: fix, allowGlobal: true, title: 'Fix: $name')),
          child: const Row(mainAxisSize: MainAxisSize.min, children: [Icon(Icons.auto_fix_high, size: 16), SizedBox(width: 6), Text('Fix with AI')]),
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
        'file-exists' => 'No rendered video',
        'resolution' => 'Wrong video size',
        'duration-matches' => 'Video length mismatch',
        'under-60s' => 'Over 60 seconds',
        'has-audio' => 'No audio',
        'loudness' => 'Loudness is off',
        'file-size' => 'Large file',
        'scene-frames' => 'A scene rendered black',
        'first-frame' => 'First frame is black',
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
