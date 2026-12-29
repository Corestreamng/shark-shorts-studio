import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shark_shorts_studio/theme.dart';
import 'package:shark_shorts_studio/widgets/job_card.dart';

void main() {
  Widget wrap(Widget child) => MaterialApp(theme: AbyssalTheme.build(Brightness.dark), home: Scaffold(body: Padding(padding: const EdgeInsets.all(12), child: child)));

  testWidgets('JobsStrip shows video title, friendly stage, queue status, and collapsible recent jobs', (t) async {
    String? opened, cancelled, retried, dismissed;
    await t.pumpWidget(wrap(JobsStrip(
      jobs: [
        {
          'id': '10',
          'slug': '2026-12-29-why-cats-land',
          'title': 'Why cats land on their feet',
          'stage': 'build',
          'stageLabel': 'Making your video',
          'state': 'running',
          'waiting': true,
          'ahead': 1,
          'secondsLeft': 180,
          'log': ['Waiting in line: 1 ahead of you.'],
        },
        {
          'id': '9',
          'slug': '2026-12-28-solar-flare',
          'title': 'How solar flares work',
          'stage': 'script',
          'stageLabel': 'Writing your script',
          'state': 'error',
          'error': 'The AI took too long to answer. Try again.',
          'log': [],
        },
      ],
      titleOf: (j) => '${j['title'] ?? j['slug']}',
      onOpen: (s) => opened = s,
      onCancel: (s, _) async => cancelled = s,
      onRetry: (s, _) async => retried = s,
      onDismiss: (id) => dismissed = id,
    )));

    expect(find.text('Why cats land on their feet'), findsOneWidget);
    expect(find.text('Waiting (1 ahead)'), findsOneWidget);
    expect(find.textContaining('Making your video'), findsOneWidget);
    expect(find.text('Recent jobs (1)'), findsOneWidget);

    await t.tap(find.text('Open video'));
    expect(opened, '2026-12-29-why-cats-land');

    await t.tap(find.text('Remove from queue'));
    expect(cancelled, '2026-12-29-why-cats-land');

    await t.tap(find.text('Recent jobs (1)'));
    await t.pump();
    expect(find.text('How solar flares work'), findsOneWidget);
    expect(find.text('Needs attention'), findsOneWidget);

    await t.tap(find.text('Try again'));
    expect(retried, '2026-12-28-solar-flare');

    await t.tap(find.byTooltip('Dismiss'));
    expect(dismissed, '9');
  });

  test('jobStageLabel maps internal ids to plain language', () {
    expect(jobStageLabel('build'), 'Making your video');
    expect(jobStageLabel('render'), 'Making your video');
    expect(jobStageLabel('script'), 'Writing your script');
    expect(jobStageLabel('voice'), 'Recording narration');
    expect(jobStageLabel('compose'), 'Putting scenes and voice together');
  });
}
