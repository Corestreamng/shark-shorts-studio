import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shorts_studio/api.dart';
import 'package:shorts_studio/main.dart';
import 'package:shorts_studio/screens/project_screen.dart';
import 'package:shorts_studio/screens/home_screen.dart';
import 'package:shorts_studio/state.dart';

Json fixture(String n) => jsonDecode(File('test/fixtures/$n.json').readAsStringSync()) as Json;

AppState seeded() {
  final s = AppState();
  s.api = Api('http://127.0.0.1:1', 't');
  s.health = fixture('health');
  s.project = fixture('project');
  s.slug = s.project!['slug'] as String;
  s.projects = [fixture('project')];
  return s;
}

Future<void> pumpAt(WidgetTester t, Size size, Widget Function() home, AppState s) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(Scope(state: s, child: MaterialApp(home: home())));
  await t.pump(const Duration(milliseconds: 300));
}

void main() {
  for (final size in const [Size(390, 844), Size(1280, 800), Size(920, 700)]) {
    testWidgets('project screen renders at $size', (t) async {
      await pumpAt(t, size, () => const ProjectScreen(), seeded());
      for (final label in ['Voice', 'Pictures', 'Video', 'Publish', 'Script']) {
        final f = find.text(label);
        if (f.evaluate().isNotEmpty) {
          await t.tap(f.first);
          await t.pump(const Duration(milliseconds: 300));
        }
      }
      expect(tester(t), isNull);
    });
  }

  testWidgets('home lists projects', (t) async {
    await pumpAt(t, const Size(1280, 800), () => const HomeScreen(), seeded());
    expect(find.text('Your shorts'), findsOneWidget);
  });
}

Object? tester(WidgetTester t) => t.takeException();
