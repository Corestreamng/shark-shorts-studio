import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/main.dart';
import 'package:shark_shorts_studio/screens/create_short_page.dart';
import 'package:shark_shorts_studio/screens/home_screen.dart';
import 'package:shark_shorts_studio/screens/project_screen.dart';
import 'package:shark_shorts_studio/screens/step_guide.dart';
import 'package:shark_shorts_studio/screens/steps/video_step.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/theme.dart';

Json _fixture(String n) => jsonDecode(File('test/fixtures/$n.json').readAsStringSync()) as Json;

AppState _seeded() {
  final s = AppState();
  s.api = Api('http://127.0.0.1:1', 't');
  s.health = _fixture('health');
  s.project = _fixture('project');
  s.slug = s.project!['slug'] as String;
  s.projects = [_fixture('project')];
  s.videoCount = s.videoTotal = 1;
  return s;
}

Future<void> _pump(WidgetTester t, Widget home, AppState s, {Size size = const Size(1280, 800)}) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(Scope(
    state: s,
    child: MaterialApp(
      theme: AbyssalTheme.build(Brightness.dark),
      home: home,
    ),
  ));
  await t.pump(const Duration(milliseconds: 250));
}

void main() {
  test('AppState.restore loads persisted proMode', () async {
    SharedPreferences.setMockInitialValues({'proMode': true});
    final s = AppState();
    await s.restore();
    expect(s.proMode, isTrue);
  });

  test('stepStatus distinguishes publish warnings from clean pass', () {
    final nodes = [
      {'kind': 'qa', 'status': 'fresh'},
      {'kind': 'meta', 'status': 'fresh'},
    ];
    expect(
      stepStatus(nodes, {'checks': [{'level': 'pass'}]}, StepId.publish),
      'done',
    );
    expect(
      stepStatus(nodes, {'checks': [{'level': 'pass'}, {'level': 'warn'}]}, StepId.publish),
      'warn',
    );
    expect(
      stepStatus(nodes, {'checks': [{'level': 'fail'}]}, StepId.publish),
      'stale',
    );
  });

  testWidgets('Publish StepChecklist and StepFooter surface QA warnings clearly', (t) async {
    final s = _seeded();
    final proj = Map<String, dynamic>.from(s.project!);
    proj['qa'] = {
      'checks': [
        {'name': 'ok-check', 'level': 'pass', 'detail': 'ok'},
        {'name': 'w1', 'level': 'warn', 'detail': 'warn 1'},
        {'name': 'w2', 'level': 'warn', 'detail': 'warn 2'},
      ],
    };
    proj['checklist'] = {
      'steps': [
        {
          'id': 'publish',
          'number': 5,
          'title': 'Publish',
          'goal': 'Final check.',
          'yourTurn': const [],
          'items': const [],
          'ready': true,
          'readyCount': 2,
          'total': 2,
          'status': 'done',
          'next': {'label': 'All done', 'kind': 'none'},
        },
      ],
    };
    s.project = proj;

    await _pump(
      t,
      Scaffold(
        body: StepChecklist(step: StepId.publish, go: (_) {}),
        bottomNavigationBar: StepFooter(step: StepId.publish, go: (_) {}),
      ),
      s,
    );
    expect(find.text('Ready with 2 to look at'), findsOneWidget);
    expect(find.text('Ready (2 warnings)'), findsOneWidget);
    expect(find.text('All done'), findsNothing);
    expect(find.text('All set'), findsNothing);
  });

  testWidgets('VideoStep shows Draft, Standard, and Delivery quality presets', (t) async {
    final s = _seeded()..proMode = true;
    await _pump(t, Scaffold(body: VideoStep(go: (_) {})), s);
    expect(find.text('Draft (fast)'), findsOneWidget);
    expect(find.text('Standard'), findsOneWidget);
    expect(find.text('Delivery (best)'), findsOneWidget);
  });

  testWidgets('HomeScreen renders HyperFrames style without bundled webp cleanly', (t) async {
    final s = _seeded();
    s.catalog = {
      'formats': [
        {'id': 'explainer', 'label': 'Explainer', 'blurb': 'Explain concepts.', 'defaultStyle': 'missing-hf-style'},
      ],
      'styleCategories': [
        {'id': 'motion-graphics', 'label': 'Motion graphics'},
      ],
      'artStyles': [
        {
          'id': 'missing-hf-style',
          'label': 'Missing HF Sample',
          'blurb': 'No bundled webp yet.',
          'formats': ['explainer'],
          'theme': {'ground': '#102030', 'ink': '#ffffff', 'accent': '#5fe3d2'},
          'swatch': ['#102030', '#5fe3d2'],
          'hasPoster': false,
          'hasPreview': false,
          'catalog': {'category': 'motion-graphics', 'engine': 'code'},
        },
      ],
    };
    await _pump(t, const HomeScreen(), s);
    expect(find.text('Missing HF Sample'), findsOneWidget);
    expect(find.text('HyperFrames'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('CreateShortPage edit-brief constructor exposes edit mode cleanly', (t) async {
    final s = _seeded();
    await _pump(
      t,
      const CreateShortPage(
        editSlug: 'demo',
        initialBrief: {
          'topic': 'Existing topic',
          'notes': 'Existing note',
          'format': 'explainer',
          'durationSeconds': 45,
        },
      ),
      s,
    );
    expect(find.text('Idea and look'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
