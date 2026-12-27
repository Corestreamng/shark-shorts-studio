// Pictures of the hosted screens for a person to look at:
//   VISUAL=1 flutter test test/visual_hosted_test.dart --update-goldens   (writes test/goldens/*.png, git-ignored)
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/main.dart';
import 'package:shark_shorts_studio/saas/account_screen.dart';
import 'package:shark_shorts_studio/saas/plan_screen.dart';
import 'package:shark_shorts_studio/saas/saas_api.dart';
import 'package:shark_shorts_studio/saas/settings_pages.dart';
import 'package:shark_shorts_studio/screens/create_short_page.dart';
import 'package:shark_shorts_studio/screens/home_screen.dart';
import 'package:shark_shorts_studio/screens/project_screen.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/theme.dart';
import 'saas_test.dart' show account, paidPlan, shop;
import 'visual_check_test.dart' show loadFonts;

void main() {
  final shown = Platform.environment['VISUAL'] == '1';
  Json fixture(String n) => jsonDecode(File('test/fixtures/$n.json').readAsStringSync()) as Json;

  List<Json> videos() {
    final base = fixture('project');
    Json v(int i, String title, String state, {bool made = false}) => {'slug': 'v$i', 'topic': title, 'title': title, 'format': base['format'] ?? 'howto', 'state': state, 'hasScript': state != 'draft', 'hasVideo': made, 'upToDate': state != 'stale', 'keptUntil': made ? '2027-01-25T10:00:00Z' : null};
    return [v(1, 'Why cats land on their feet', 'ready', made: true), v(2, 'How a kettle knows to switch off', 'making'), v(3, 'The harbour that sank overnight', 'stale', made: true), v(4, 'Saving with compound interest', 'draft'), v(5, 'What bats share after dark', 'posted', made: true)];
  }

  AppState hosted({String mode = 'ours', Map<String, dynamic>? subscription}) {
    SharedPreferences.setMockInitialValues({});
    final s = AppState(
      service: SaasApi('https://x.test', client: MockClient((r) async {
        http.Response j(Object o) => http.Response.bytes(utf8.encode(jsonEncode(o)), 200);
        return switch (r.url.path) {
          '/content' => j({'google': true}),
          '/plans' => j(shop),
          '/account' => j(account(mode: mode, subscription: subscription)),
          '/account/devices' => j({'devices': [{'name': 'Chrome on Linux', 'current': true}, {'name': 'Android app', 'current': false, 'lastUsed': '2026-12-20T12:00:00Z'}]}),
          '/account/storage' => j({'used': 188743680, 'limit': 524288000, 'total': 34, 'videos': [for (final v in videos()) {'slug': v['slug'], 'title': v['title'], 'bytes': 9000000}]}),
          '/support' => j({'total': 1, 'messages': [{'text': 'Where is my video?', 'sent': '2026-12-20T12:00:00Z', 'answer': 'It is under Your videos, marked Ready.', 'new': true}]}),
          _ => j({}),
        };
      })),
    )..saas!.token = 'id.secret';
    s.api = Api('http://127.0.0.1:1', 't');
    s.health = fixture('health');
    s.catalog = fixture('catalog');
    s.account = account(mode: mode, subscription: subscription);
    s.projects = videos();
    s.videoCount = s.videoTotal = 34;
    return s;
  }

  final screens = <String, (AppState Function(), Widget Function())>{
    'home': (hosted, () => const HomeScreen()),
    'settings': (hosted, () => const AccountScreen()),
    'plan_free': (hosted, () => const PlanScreen()),
    'plan_paid_own': (() => hosted(mode: 'own', subscription: paidPlan), () => const PlanScreen()),
    'account': (hosted, () => const YourAccountScreen()),
    'defaults': (hosted, () => const MyVideosScreen()),
    'storage': (hosted, () => const StorageScreen()),
    'help': (hosted, () => const HelpScreen()),
    'new_video': (hosted, () => const CreateShortPage()),
    'video': (() => hosted()..project = fixture('project')..slug = 'demo', () => const ProjectScreen()),
  };

  // What the studio API answers in these pictures.
  http.Client studio() => MockClient((r) async => http.Response.bytes(utf8.encode(jsonEncode(switch (r.url.path) {
        '/api/settings' => {'config': {'providers': {'tts': 'kokoro'}, 'voice': {}, 'newVideo': {'kokoroVoice': 'bf_emma'}}, 'kokoro': {'installed': true, 'voices': ['af_heart', 'bf_emma', 'piper:en_US-amy-medium']}, 'pace': {'current': {'lengthScale': 0.95, 'sentencePause': 0.15, 'sceneTail': 0.25, 'wordsPerSecond': 2.65}, 'limits': {'lengthScale': [0.6, 2], 'sentencePause': [0, 1.5], 'sceneTail': [0, 2], 'wordsPerSecond': [1.5, 3.5]}}, 'presenters': {'list': []}},
        '/api/catalog' => fixture('catalog'),
        _ => <String, dynamic>{},
      })), 200));

  for (final (at, size) in const [('phone', Size(390, 844)), ('desktop', Size(1280, 800))]) {
    for (final b in Brightness.values) {
      for (final e in screens.entries) {
        testWidgets('${e.key} $at ${b.name}', skip: !shown, (t) => http.runWithClient(() async {
          await loadFonts();
          t.view.physicalSize = size;
          t.view.devicePixelRatio = 1;
          addTearDown(t.view.reset);
          final s = e.value.$1();
          await s.saas!.restore();
          final theme = AbyssalTheme.build(b);
          await t.pumpWidget(Scope(state: s, child: MaterialApp(debugShowCheckedModeBanner: false, theme: theme.copyWith(textTheme: theme.textTheme.apply(fontFamily: 'Roboto')), home: e.value.$2())));
          for (var i = 0; i < 4; i++) {
            await t.pump(const Duration(milliseconds: 300));
          }
          await expectLater(find.byType(MaterialApp), matchesGoldenFile('goldens/hosted_${e.key}_${at}_${b.name}.png'));
        }, studio));
      }
    }
  }
}
