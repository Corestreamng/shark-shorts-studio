import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/main.dart';
import 'package:shark_shorts_studio/screens/project_screen.dart';
import 'package:shark_shorts_studio/screens/step_guide.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/theme.dart';
import 'package:shark_shorts_studio/widgets/common.dart';
import 'package:shark_shorts_studio/widgets/voice_try_card.dart';

/// Renders real screens with the real font to PNG files for a human to look at:
///   flutter test test/visual_check_test.dart --update-goldens   (writes test/goldens/*.png, git-ignored)
Future<void> loadFonts() async {
  final l = FontLoader('Roboto');
  for (final f in ['Regular', 'Medium', 'Bold']) {
    l.addFont(Future.value(ByteData.view(File('assets/fonts/Roboto-$f.ttf').readAsBytesSync().buffer)));
  }
  await l.load();
}

Json step(String id, int n, String title, String goal, List<Json> turn, List<Json> items, {bool ready = false, Json? next}) =>
    {'id': id, 'number': n, 'title': title, 'goal': goal, 'yourTurn': turn, 'items': items, 'ready': ready, 'readyCount': items.where((i) => i['status'] == 'ready').length, 'total': items.length, 'status': 'partial',
     'next': next ?? {'label': 'Next', 'kind': 'go', 'target': 'pictures'}};

AppState state() {
  final s = AppState();
  s.api = Api('http://127.0.0.1:1', 't');
  s.health = {'ok': true};
  final steps = [
    step('script', 1, 'Script', 'x', [], [], ready: true),
    step('voice', 2, 'Voice', 'Choose who reads it and how fast. Listen to a sample of your own words before you decide.',
        [{'text': 'Pick a narrator', 'required': true}, {'text': 'Set the speed', 'required': false}],
        [{'id': 'narrator', 'label': 'Someone to read it', 'status': 'ready', 'detail': 'Narrator ready (kokoro)', 'required': true},
         {'id': 'spoken', 'label': 'Every part is spoken', 'status': 'attention', 'detail': '12 of 20 parts are spoken', 'required': true, 'fix': {'label': 'Make the voices', 'action': 'run', 'stage': 'voice'}},
         {'id': 'length', 'label': 'Length fits', 'status': 'ready', 'detail': 'About 2 min 16 s, right for this kind of video', 'required': false}],
        next: {'label': 'Make the voices', 'kind': 'run', 'stage': 'voice', 'because': '12 of 20 parts are spoken'}),
    step('pictures', 3, 'Pictures', 'x', [], []), step('video', 4, 'Video', 'x', [], []), step('publish', 5, 'Publish', 'x', [], []),
  ];
  s.project = {'slug': 'demo', 'checklist': {'steps': steps, 'current': 'voice', 'allDone': false}};
  return s;
}

void main() {
  for (final (name, size, open) in const [('phone', Size(390, 844), false), ('phone_open', Size(390, 844), true), ('desktop', Size(1280, 800), false)]) {
    testWidgets('video so far looks right: $name', skip: Platform.environment['VISUAL'] != '1', (t) async {
      await loadFonts();
      t.view.physicalSize = size;
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final s = AppState()..api = Api('http://127.0.0.1:1', 't');
      s.health = jsonDecode(File('test/fixtures/health.json').readAsStringSync()) as Json;
      s.project = jsonDecode(File('test/fixtures/project.json').readAsStringSync()) as Json;
      s.slug = '${s.project!['slug']}';
      final theme = AbyssalTheme.build(Brightness.dark);
      await t.pumpWidget(Scope(state: s, child: MaterialApp(debugShowCheckedModeBanner: false, theme: theme.copyWith(textTheme: theme.textTheme.apply(fontFamily: 'Roboto')), home: const ProjectScreen())));
      await t.pump(const Duration(milliseconds: 400));
      if (open) {
        await t.tap(find.text('Your video so far'));
        await t.pump();
        await t.pump(const Duration(seconds: 1));
      }
      await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/sofar_$name.png'));
    });
  }
  // Opt-in: writes PNGs for a person to look at. Run with VISUAL=1.
  final enabled = Platform.environment['VISUAL'] == '1';
  for (final (name, size) in const [('phone', Size(390, 844)), ('desktop', Size(1280, 800))]) {
    testWidgets('voice step looks right: $name', skip: !enabled, (t) async {
      await loadFonts();
      t.view.physicalSize = size;
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final settings = {'config': {'voice': {'kokoroVoice': 'af_heart'}}, 'kokoro': {'installed': true, 'voices': ['af_heart', 'am_michael', 'bf_emma']}, 'pace': {'current': {'lengthScale': 0.95}}};
      await t.pumpWidget(Scope(
        state: state(),
        child: MaterialApp(
          theme: AbyssalTheme.build(Brightness.dark).copyWith(textTheme: AbyssalTheme.build(Brightness.dark).textTheme.apply(fontFamily: 'Roboto')),
          home: Scaffold(body: Builder(builder: (c) => Column(children: [
            Expanded(child: SingleChildScrollView(child: Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              StepGuide(step: StepId.voice, go: (_) {}),
              const SizedBox(height: 14),
              VoiceTryCard(text: 'Every GPS satellite carries an atomic clock. And up there, time runs faster.', settings: settings, hear: (v, s, w, p) async {}, save: (v, s) async {}),
            ])))),
            StepFooter(step: StepId.voice, go: (_) {}),
          ]))),
        ),
      ));
      await t.pumpAndSettle();
      await expectLater(find.byType(Scaffold), matchesGoldenFile('goldens/voice_$name.png'));
    });
  }
}
