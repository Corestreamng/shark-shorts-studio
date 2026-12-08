import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shorts_studio/api.dart';
import 'package:shorts_studio/main.dart';
import 'package:shorts_studio/screens/project_screen.dart';
import 'package:shorts_studio/screens/home_screen.dart';
import 'package:shorts_studio/state.dart';
import 'package:shorts_studio/screens/style_picker.dart';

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

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('script step shows review, versions and locks at $size', (t) async {
      await pumpAt(t, size, () => const ProjectScreen(), seeded());
      final tab = find.textContaining('Script').evaluate().isNotEmpty ? find.textContaining('Script') : find.text('Script');
      if (tab.evaluate().isNotEmpty) await t.tap(tab.last);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Quality review'), findsOneWidget);
      expect(find.text('62'), findsOneWidget);
      expect(find.textContaining('Fix 1 main issue'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Did it get better?'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.textContaining('beat the original in both orders'), findsOneWidget);
      expect(find.textContaining('Version 2 vs 5'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Other versions'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('Use'), findsWidgets);
      await t.scrollUntilVisible(find.text('Keep the look consistent'), 300, scrollable: find.byType(Scrollable).first);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('art and drama style pickers render and select at $size', (t) async {
      final cat = fixture('catalog');
      String? picked;
      String? drama = 'revenge-reversal';
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StatefulBuilder(builder: (c, set) => Column(children: [
        ArtStylePicker(catalog: cat, format: 'stickman-doc', selected: picked, recommended: 'paper-stickman', onPick: (id) => set(() => picked = id)),
        DramaStylePicker(catalog: cat, selected: drama, onPick: (id) => set(() => drama = id)),
      ])))), seeded());
      expect(find.text('Stickman on paper'), findsOneWidget);
      expect(find.text('Picture book'), findsNothing, reason: 'styles are filtered by format');
      await t.tap(find.text('Risograph print'));
      await t.pump();
      expect(picked, 'risograph');
      await t.tap(find.text('Family secret'));
      await t.pump();
      expect(drama, 'family-secret');
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('home lists projects', (t) async {
    await pumpAt(t, const Size(1280, 800), () => const HomeScreen(), seeded());
    expect(find.text('Your shorts'), findsOneWidget);
  });
}

Object? tester(WidgetTester t) => t.takeException();
