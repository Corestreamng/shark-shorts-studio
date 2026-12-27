import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shark_shorts_studio/screens/editor_screen.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/main.dart';
import 'package:shark_shorts_studio/theme.dart';
import 'package:shark_shorts_studio/screens/connect_screen.dart';
import 'package:shark_shorts_studio/screens/project_screen.dart';
import 'package:shark_shorts_studio/screens/steps/scene_studio.dart';
import 'package:shark_shorts_studio/screens/steps/pictures_step.dart';
import 'package:shark_shorts_studio/screens/home_screen.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/screens/style_picker.dart';
import 'package:shark_shorts_studio/screens/pace_card.dart';
import 'package:shark_shorts_studio/widgets/about_card.dart';
import 'package:shark_shorts_studio/widgets/cli_path_card.dart';
import 'package:shark_shorts_studio/screens/step_guide.dart';
import 'package:shark_shorts_studio/widgets/voice_try_card.dart';
import 'package:shark_shorts_studio/widgets/storyboard_card.dart';
import 'package:shark_shorts_studio/widgets/try_preview.dart';
import 'package:shark_shorts_studio/widgets/look_try_card.dart';
import 'package:shark_shorts_studio/screens/guide_screen.dart';
import 'package:shark_shorts_studio/screens/presenter_picker.dart';
import 'package:shark_shorts_studio/screens/resources_screen.dart';
import 'package:shark_shorts_studio/screens/settings_screen.dart';
import 'package:shark_shorts_studio/widgets/conversation_options.dart';

Json fixture(String n) => jsonDecode(File('test/fixtures/$n.json').readAsStringSync()) as Json;

AppState seeded() {
  final s = AppState();
  s.api = Api('http://127.0.0.1:1', 't');
  s.health = fixture('health');
  s.project = fixture('project');
  s.slug = s.project!['slug'] as String;
  s.projects = [fixture('project')];
  s.videoCount = s.videoTotal = 1;
  return s;
}

Future<void> pumpAt(WidgetTester t, Size size, Widget Function() home, AppState s, {Brightness brightness = Brightness.dark}) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(Scope(
    state: s,
    child: MaterialApp(
      theme: AbyssalTheme.build(Brightness.light),
      darkTheme: AbyssalTheme.build(Brightness.dark),
      themeMode: brightness == Brightness.dark ? ThemeMode.dark : ThemeMode.light,
      home: home(),
    ),
  ));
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

  testWidgets('the video so far stays beside the step on a wide screen', (t) async {
    await pumpAt(t, const Size(1280, 800), () => const ProjectScreen(), seeded());
    expect(find.text('Your video so far'), findsOneWidget);
    expect(find.textContaining('Scene 1 of 6'), findsOneWidget);
    await t.tap(find.byTooltip('Next scene'));
    await t.pump();
    expect(find.textContaining('Scene 2 of 6'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('on a phone the preview is one line that opens', (t) async {
    await pumpAt(t, const Size(390, 844), () => const ProjectScreen(), seeded());
    expect(find.text('Your video so far'), findsOneWidget);
    expect(find.byTooltip('Next scene'), findsNothing);
    await t.tap(find.text('Your video so far'));
    await t.pump(const Duration(milliseconds: 500));
    expect(find.byTooltip('Next scene'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('simple mode shows the words first and no expert tools at $size', (t) async {
      await pumpAt(t, size, () => const ProjectScreen(), seeded());
      final tab = find.textContaining('Script').evaluate().isNotEmpty ? find.textContaining('Script') : find.text('Script');
      if (tab.evaluate().isNotEmpty) await t.tap(tab.last);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Hook & title'), findsOneWidget);
      expect(find.text('Review & Facts'), findsNothing);
      expect(find.text('Cast & Locks'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('the editor shows the video, a timeline and the words of one scene at $size', (t) async {
      final s = seeded();
      await pumpAt(t, size, () => const EditorScreen(), s);
      expect(find.text('Scene 1 of 6'), findsOneWidget);
      expect(find.text('Change picture'), findsOneWidget);
      expect(find.text('Ask AI'), findsOneWidget);
      expect(find.text('Camera motion'), findsNothing, reason: 'simple mode');
      expect(find.text('Save change'), findsNothing);
      await t.enterText(find.widgetWithText(TextField, 'What is said'), 'A better line.');
      await t.pump();
      expect(find.text('Save change'), findsOneWidget);
      expect(s.hasEdits!(), isTrue);
      await t.ensureVisible(find.text('Undo typing'));
      await t.tap(find.text('Undo typing'));
      await t.pump();
      expect(find.text('Save change'), findsNothing);
      await t.ensureVisible(find.byTooltip('Next scene'));
      await t.tap(find.byTooltip('Next scene'));
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Scene 2 of 6'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('the pro editor adds camera, picture idea and scene order at $size', (t) async {
      final s = seeded()..proMode = true;
      await pumpAt(t, size, () => const EditorScreen(), s);
      final list = find.byType(Scrollable).first;
      await t.scrollUntilVisible(find.text('Move later'), 200, scrollable: list);
      expect(find.text('Camera motion'), findsOneWidget);
      expect(find.text('Duplicate'), findsOneWidget);
      expect(find.text('Delete'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('script step shows review, versions and locks at $size', (t) async {
      await pumpAt(t, size, () => const ProjectScreen(), seeded()..proMode = true);
      final tab = find.textContaining('Script').evaluate().isNotEmpty ? find.textContaining('Script') : find.text('Script');
      if (tab.evaluate().isNotEmpty) await t.tap(tab.last);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Quality review'), findsOneWidget);
      expect(find.text('62'), findsOneWidget);
      expect(find.textContaining('Fix 1 main issue'), findsOneWidget);
      await t.ensureVisible(find.text('Review & Facts'));
      await t.pumpAndSettle();
      await t.tap(find.text('Review & Facts'));
      await t.pumpAndSettle();
      await t.scrollUntilVisible(find.text('Did it get better?'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.textContaining('beat the original in both orders'), findsOneWidget);
      expect(find.textContaining('Version 2 vs 5'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Other versions'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('Use'), findsWidgets);
      await t.ensureVisible(find.text('Cast & Locks'));
      await t.pumpAndSettle();
      await t.tap(find.text('Cast & Locks'));
      await t.pumpAndSettle();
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

  for (final b in const [Brightness.dark, Brightness.light]) {
    for (final size in const [Size(390, 844), Size(1280, 800)]) {
      testWidgets('home lists projects and status bar ($b) at $size', (t) async {
        final s = seeded()..proMode = true;
        s.health = {
          ...s.health!,
          'workspace': '/tmp/shark-ws',
          'lan': {'port': 8787, 'urls': ['http://192.168.1.50:8787'], 'web': true},
        };
        await pumpAt(t, size, () => const HomeScreen(), s, brightness: b);
        expect(find.text('Your videos'), findsOneWidget);
        expect(find.textContaining('Phone server'), findsOneWidget);
        expect(find.textContaining('CLI'), findsOneWidget);
        expect(find.textContaining(RegExp('^(Draft|Ready|Posted|Being made|Needs updating|Needs a fix)\$')), findsWidgets);
        expect(t.takeException(), isNull);
      });

      testWidgets('connect screen renders cleanly ($b) at $size', (t) async {
        final s = AppState();
        await pumpAt(t, size, () => const ConnectScreen(), s, brightness: b);
        expect(find.text('Shark Shorts Studio'), findsOneWidget);
        expect(find.text('Connect'), findsOneWidget);
        expect(t.takeException(), isNull);
      });
    }
  }

  const pace = {
    'current': {'lengthScale': 1.45, 'sentencePause': 0.3, 'sceneTail': 0.35, 'wordsPerSecond': 2.0},
    'defaults': {'lengthScale': 1.45, 'sentencePause': 0.3, 'sceneTail': 0.35, 'wordsPerSecond': 2.0},
    'limits': {'lengthScale': [0.7, 2.0], 'sentencePause': [0, 1.5], 'sceneTail': [0, 2], 'wordsPerSecond': [1, 4]},
    'sample': 'A sample sentence.',
  };
  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('pace card renders, marks unsaved changes at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: PaceCard(pace: pace, onSaved: (_) {}))), seeded());
      expect(find.text('Narration pace'), findsOneWidget);
      expect(find.byType(Slider), findsNWidgets(4));
      expect(find.text('Play sample'), findsOneWidget);
      expect(find.text('not saved'), findsNothing);
      await t.drag(find.byType(Slider).first, const Offset(60, 0));
      await t.pump();
      expect(find.text('not saved'), findsOneWidget);
      expect(find.textContaining('default 1.45'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('presenter tiles pick none/default at $size', (t) async {
      var picked = '';
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: PresenterTiles(list: const [], selected: 'none', extra: const ['default', 'My default'], onPick: (id) => picked = id))), seeded());
      expect(find.text('No presenter'), findsOneWidget);
      await t.tap(find.text('My default'));
      expect(picked, 'default');
      expect(t.takeException(), isNull);
    });
    testWidgets('direction card shows the palette and re-pick buttons at $size', (t) async {
      final s = seeded();
      s.project = {...s.project!, 'artStyle': {'id': 'night-lab', 'label': 'Night lab', 'graphics': 'code'}, 'direction': {
        'concept': 'A field notebook on warm paper', 'mode': 'light',
        'palette': {'ground': '#f4f1ea', 'ink': '#1b1c20', 'accent': '#b5452b', 'accent2': '#2f6b5a', 'dim': '#6b6f78', 'grid': '#d4d0c6'},
        'fonts': {'caption': 'Playfair Display', 'value': 'Playfair Display', 'label': 'Space Mono'}, 'captionStyle': 'serif-fill', 'motif': 'paper'}};
      await pumpAt(t, size, () => const Scaffold(body: SingleChildScrollView(child: DirectionCard())), s);
      expect(find.text('A field notebook on warm paper'), findsOneWidget);
      expect(find.text('New look'), findsOneWidget);
      expect(find.text('Light'), findsOneWidget);
      expect(find.textContaining('Playfair Display'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('about card credits both authors', (t) async {
    await pumpAt(t, const Size(390, 844), () => const Scaffold(body: AboutCard()), seeded());
    expect(find.text('Shark Shorts Studio'), findsOneWidget);
    expect(find.textContaining('walshak'), findsWidgets);
    expect(find.textContaining('Corestreamng'), findsWidgets);
    expect(t.takeException(), isNull);
  });

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('guide has all five steps and the marks legend at $size', (t) async {
      await pumpAt(t, size, () => const GuideScreen(), seeded());
      for (final step in ['1 · Script', '2 · Voice', '3 · Pictures', '4 · Video', '5 · Publish']) {
        expect(find.text(step), findsOneWidget);
      }
      await t.tap(find.text('2 · Voice'));
      await t.pumpAndSettle();
      expect(find.textContaining('Kokoro is free'), findsOneWidget);
      await t.scrollUntilVisible(find.text('What the marks mean'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('What the marks mean'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('resources screen shows data folder, models, voices and licenses at $size', (t) async {
      final sample = <String, dynamic>{
        'dataDir': '/tmp/shark-data',
        'dataSizeMB': 420,
        'freeGB': 50.2,
        'bundled': false,
        'items': [
          {
            'id': 'kokoro-model',
            'group': 'Voice',
            'title': 'Kokoro voice model',
            'description': 'The free, natural narrator.',
            'license': 'Apache-2.0',
            'commercial': 'yes',
            'status': 'installed',
            'variants': [
              {'id': 'full', 'label': 'Full quality', 'sizeMB': 326, 'installed': true},
              {'id': 'small', 'label': 'Smaller (half-size)', 'sizeMB': 163, 'installed': false},
            ],
          },
          {
            'id': 'kokoro-voices',
            'group': 'Voice',
            'title': 'Kokoro narrators (by language)',
            'description': 'English voices come with the model.',
            'license': 'Apache-2.0',
            'commercial': 'yes',
            'status': 'installed',
            'needsModel': false,
            'packs': [
              {'id': 'en-US', 'label': 'English (US)', 'base': true, 'voices': ['af_heart'], 'installed': true},
              {'id': 'es', 'label': 'Spanish', 'base': false, 'voices': ['ef_dora'], 'installed': false},
            ],
          },
          {
            'id': 'style-previews',
            'group': 'Catalog',
            'title': 'Style previews',
            'description': 'Short 5-second video loops.',
            'license': 'Built in CI',
            'commercial': 'yes',
            'status': 'missing',
            'sizeMB': 3,
            'count': 0,
          },
          {
            'id': 'tools',
            'group': 'Tools',
            'title': 'Built-in tools',
            'description': 'Isolated tools.',
            'license': 'Node MIT · Python PSF · FFmpeg GPL-3.0',
            'commercial': 'yes',
            'status': 'info',
            'tools': [
              {'name': 'Node.js', 'source': 'app', 'detail': 'v24.0.0'},
              {'name': 'ffmpeg', 'source': 'bundled', 'detail': '7.1'},
            ],
          },
        ],
      };
      await pumpAt(t, size, () => ResourcesScreen(initial: sample), seeded());
      expect(find.text('Data folder'), findsOneWidget);
      expect(find.text('/tmp/shark-data'), findsOneWidget);
      expect(find.text('Kokoro voice model'), findsOneWidget);
      expect(find.text('Monetize OK'), findsWidgets);
      await t.scrollUntilVisible(find.text('Licences & built-in tools'), 300, scrollable: find.byType(Scrollable).first);
      await t.ensureVisible(find.text('Licences & built-in tools'));
      await t.pumpAndSettle();
      await t.tap(find.text('Licences & built-in tools'));
      await t.pumpAndSettle();
      expect(find.text('Node.js'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('settings screen shows active model and dynamic local/provider models at $size', (t) async {
      final st = fixture('settings');
      st['config'] = {
        ...st['config'] as Json,
        'providers': {'llm': 'gemini', 'tts': 'piper', 'image': 'placeholder'},
      };
      st['doctor'] = {
        ...st['doctor'] as Json,
        'resolved': {'llm': 'gemini', 'llmModel': 'gemini-2.5-flash', 'tts': 'piper', 'image': 'placeholder'},
      };
      st['llmProviders'] = [
        {'id': 'claude-cli', 'label': 'Claude Code', 'available': false, 'inChain': false, 'model': 'default', 'isDefault': true, 'envKey': 'CLAUDE_CLI_MODEL'},
        {'id': 'gemini', 'label': 'Gemini API', 'available': true, 'inChain': true, 'model': 'gemini-2.5-flash', 'isDefault': false, 'envKey': 'GEMINI_MODEL'},
      ];
      final models = <String, dynamic>{
        'active': {'provider': 'gemini', 'label': 'Gemini API', 'model': 'gemini-2.5-flash', 'isDefault': false, 'envKey': 'GEMINI_MODEL'},
        'providers': {
          'gemini': {
            'current': 'gemini-2.5-flash',
            'isDefault': false,
            'envKey': 'GEMINI_MODEL',
            'available': true,
            'models': [
              {'id': 'gemini-2.5-flash', 'label': 'Gemini 2.5 Flash'},
              {'id': 'gemini-2.5-pro', 'label': 'Gemini 2.5 Pro'},
            ],
          },
        },
        'localSources': [
          {
            'id': 'ollama',
            'label': 'Ollama (local)',
            'provider': 'openai',
            'baseUrl': 'http://127.0.0.1:11434/v1',
            'reachable': true,
            'models': [
              {'id': 'qwen2.5:14b'},
              {'id': 'llama3.2'},
            ],
          },
        ],
      };
      await pumpAt(t, size, () => SettingsScreen(initial: st, initialModels: models), seeded());
      await t.tap(find.text('AI Writer'));
      await t.pumpAndSettle();
      expect(find.textContaining('Active: Gemini API'), findsOneWidget);
      expect(find.text('Get Gemini API key'), findsOneWidget);
      expect(find.textContaining('gemini-2.5-flash'), findsWidgets);
      expect(find.text('Detected local AI servers'), findsOneWidget);
      expect(find.text('qwen2.5:14b'), findsOneWidget);
      expect(find.text('Test AI'), findsOneWidget);

      final moreCli = find.textContaining('More CLI & custom connectors');
      if (moreCli.evaluate().isNotEmpty) {
        await t.ensureVisible(moreCli.first);
        await t.tap(moreCli.first);
        await t.pumpAndSettle();
      }
      final claudeCard = find.text('Claude Code').last; // .first is the closed section's subtitle
      await t.ensureVisible(claudeCard);
      await t.tap(claudeCard);
      await t.pumpAndSettle();
      expect(find.text('claude login'), findsOneWidget);
      expect(find.text('Setup guide'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('failed script job keeps error logs visible and copyable', (t) async {
    final s = seeded();
    s.project = {...s.project!, 'hasScript': false, 'script': null, 'plan': {'nodes': [], 'stale': []}};
    s.job = {
      'id': 'job1',
      'slug': s.slug,
      'stage': 'script',
      'state': 'error',
      'error': 'Gemini API 429: You exceeded your current quota',
      'log': ['▶ script', 'llm: gemini', '✗ Gemini API 429: You exceeded your current quota'],
    };
    await pumpAt(t, const Size(1280, 800), () => const ProjectScreen(), s);
    expect(find.textContaining('Failed (script)'), findsOneWidget);
    expect(find.textContaining('You exceeded your current quota'), findsWidgets);
    expect(find.text('Copy error'), findsWidgets);
    expect(find.text('Try writing script again'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('running job with warning or error in logs shows Recovering instead of plain Working', (t) async {
    final s = seeded();
    s.job = {
      'id': 'job2',
      'slug': s.slug,
      'stage': 'script',
      'state': 'running',
      'log': ['▶ script', '! provider web search unavailable (429); improvising with HTTP search…'],
    };
    await pumpAt(t, const Size(1280, 800), () => const ProjectScreen(), s);
    expect(find.textContaining('Recovering ·'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    Json cli({bool available = true, bool installed = false, bool ready = false, bool bySystem = false, String detail = 'Not on your PATH yet.', String reason = ''}) =>
        {'available': available, 'installed': installed, 'ready': ready, 'bySystem': bySystem, 'detail': detail, 'reason': reason, 'command': 'shark-shorts-studio-cli'};

    testWidgets('command line card: add then remove at $size', (t) async {
      var state = cli();
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: CliPathCard(
        load: () async => state,
        add: () async => state = cli(installed: true, ready: true, detail: 'On your PATH.'),
        remove: () async => state = cli(),
      ))), seeded());
      await t.pumpAndSettle();
      expect(find.text('Not on PATH'), findsOneWidget);
      await t.tap(find.text('Add to PATH'));
      await t.pumpAndSettle();
      expect(find.text('On PATH'), findsOneWidget);
      expect(find.text('Remove from PATH'), findsOneWidget);
      await t.tap(find.text('Remove from PATH'));
      await t.pumpAndSettle();
      expect(find.text('Add to PATH'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('command line card: unavailable on a remote engine at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: CliPathCard(load: () async => cli(available: false, reason: 'Open the app on the computer that runs the engine.'), add: () async => cli(), remove: () async => cli())), seeded());
      await t.pumpAndSettle();
      expect(find.text('Not available here'), findsOneWidget);
      expect(find.textContaining('runs the engine'), findsOneWidget);
      expect(find.text('Add to PATH'), findsNothing);
    });

    testWidgets('command line card: no button when a package already added the command at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: CliPathCard(load: () async => cli(installed: true, ready: true, bySystem: true, detail: 'Already on PATH (added by the installer).'), add: () async => cli(), remove: () async => cli())), seeded());
      await t.pumpAndSettle();
      expect(find.text('Added by installer'), findsOneWidget);
      expect(find.text('Add to PATH'), findsNothing);
      expect(find.text('Remove from PATH'), findsNothing);
    });

    testWidgets('command line card shows an error instead of failing silently at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: CliPathCard(load: () async => cli(), add: () async => throw ApiException('a file we did not create is in the way', 400), remove: () async => cli())), seeded());
      await t.pumpAndSettle();
      await t.tap(find.text('Add to PATH'));
      await t.pumpAndSettle();
      expect(find.textContaining('did not create'), findsOneWidget);
      expect(find.text('Add to PATH'), findsOneWidget);
    });
  }

  Json stepJson(String id, int n, String title, {bool ready = false, List<Json>? items, Json? next, int readyCount = 0}) => {
    'id': id, 'number': n, 'title': title, 'goal': 'What happens on the $title step, in plain words.',
    'yourTurn': [{'text': 'Make the main choice', 'required': true}, {'text': 'Fine-tune it', 'required': false}],
    'items': items ?? [{'id': 'a', 'label': 'First thing', 'status': 'ready', 'required': true}, {'id': 'b', 'label': 'Second thing', 'status': 'todo', 'required': true, 'detail': 'Not done yet.', 'fix': {'label': 'Do the second thing', 'action': 'run', 'stage': 'voice'}}],
    'ready': ready, 'readyCount': readyCount, 'total': items?.length ?? 2, 'status': ready ? 'done' : 'partial',
    'next': next ?? {'label': 'Do the second thing', 'kind': 'run', 'stage': 'voice', 'because': 'Not done yet.'},
  };
  AppState withChecklist(List<Json> steps) {
    final s = seeded();
    s.project = {...s.project!, 'checklist': {'steps': steps, 'current': steps.first['id'], 'allDone': false}};
    return s;
  }
  List<Json> allSteps({bool firstReady = false}) => [
    stepJson('script', 1, 'Script', ready: firstReady, readyCount: firstReady ? 2 : 1, next: firstReady ? {'label': 'Next: choose the voice', 'kind': 'go', 'target': 'voice'} : null,
        items: firstReady ? [{'id': 'a', 'label': 'Topic is set', 'status': 'ready', 'required': true}, {'id': 'b', 'label': 'Script is written', 'status': 'ready', 'required': true}] : null),
    stepJson('voice', 2, 'Voice'), stepJson('pictures', 3, 'Pictures'), stepJson('video', 4, 'Video'), stepJson('publish', 5, 'Publish'),
  ];

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('step guide says where you are, what to do and what is ready at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StepGuide(step: StepId.script, go: (_) {}))), withChecklist(allSteps()));
      expect(find.text('Step 1 of 5 · Script'), findsOneWidget);
      expect(find.text('Your turn'), findsNothing, reason: 'the checklist is the one list of things to do');
      expect(find.text('Ready to move on?'), findsOneWidget);
      expect(find.text('1 of 2 ready'), findsOneWidget);
      expect(find.text('Do the second thing'), findsOneWidget, reason: 'an unfinished item offers its fix');
      expect(t.takeException(), isNull);
    });

    testWidgets('a finished step collapses its list to All set at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StepGuide(step: StepId.script, go: (_) {}))), withChecklist(allSteps(firstReady: true)));
      expect(find.text('All set'), findsOneWidget);
      expect(find.text('Ready to move on?'), findsNothing);
      expect(find.text('Topic is set'), findsNothing, reason: 'collapsed until tapped');
      await t.tap(find.text('All set'));
      await t.pumpAndSettle();
      expect(find.text('Topic is set'), findsOneWidget);
    });

    testWidgets('footer: a ready step offers a plain Next that moves forward; no Back on the first step at $size', (t) async {
      StepId? went;
      await pumpAt(t, size, () => Scaffold(body: Column(children: [const Spacer(), StepFooter(step: StepId.script, go: (x) => went = x)])), withChecklist(allSteps(firstReady: true)));
      expect(find.text('Back'), findsNothing);
      expect(find.text('2 of 2 ready'), findsOneWidget);
      await t.tap(find.text('Next: choose the voice'));
      expect(went, StepId.voice);
    });

    testWidgets('footer: later steps have Back, and Next says what it will do when the step is not ready at $size', (t) async {
      StepId? went;
      await pumpAt(t, size, () => Scaffold(body: Column(children: [const Spacer(), StepFooter(step: StepId.voice, go: (x) => went = x)])), withChecklist(allSteps()));
      expect(find.text('Do the second thing'), findsOneWidget, reason: 'Next names the thing that is missing, not a vague Continue');
      await t.tap(find.text('Back'));
      expect(went, StepId.script);
    });

    testWidgets('footer: a blocked step explains itself instead of doing nothing at $size', (t) async {
      final steps = allSteps();
      steps[0] = stepJson('script', 1, 'Script', next: {'label': 'Fix the facts', 'kind': 'none', 'because': 'Two lines look wrong and should be fixed.'});
      await pumpAt(t, size, () => Scaffold(body: Column(children: [const Spacer(), StepFooter(step: StepId.script, go: (_) {})])), withChecklist(steps));
      await t.tap(find.text('Fix the facts'));
      await t.pump();
      expect(find.textContaining('look wrong'), findsOneWidget);
    });
  }

  test('firstLines keeps whole sentences and never cuts mid-word', () {
    expect(firstLines('Short one. Another.'), 'Short one. Another.');
    final long = 'Every GPS satellite carries an atomic clock. ${'And up there time runs faster, by a tiny amount every single day. ' * 6}';
    final r = firstLines(long);
    expect(r.length <= 221, isTrue);
    expect(r.endsWith('.') || r.endsWith('…'), isTrue);
  });

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('hear your own words: trying a voice changes nothing until you tap Use this voice at $size', (t) async {
      final heard = <String>[];
      var saved = '';
      final settings = {'config': {'voice': {'kokoroVoice': 'af_heart'}}, 'kokoro': {'installed': true, 'voices': ['af_heart', 'am_michael', 'bf_emma']}, 'pace': {'current': {'lengthScale': 0.95}}};
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: VoiceTryCard(
        text: 'Every GPS satellite carries an atomic clock.', settings: settings,
        hear: (v, sp) async => heard.add('$v@$sp'), save: (v, sp) async => saved = '$v@$sp'))), seeded());
      expect(find.text('Hear your own words'), findsOneWidget);
      expect(find.textContaining('atomic clock'), findsOneWidget, reason: 'it speaks YOUR words');
      expect(find.text('Use this voice'), findsNothing, reason: 'nothing to keep until something is tried');
      await t.tap(find.text('Faster'));
      await t.pump();
      expect(find.text('Trying: not saved yet'), findsOneWidget);
      expect(find.text('Use this voice'), findsOneWidget);
      await t.tap(find.text('Hear it'));
      await t.pumpAndSettle();
      expect(heard, ['af_heart@0.88']);
      expect(saved, '', reason: 'hearing does not save');
      await t.tap(find.text('Use this voice'));
      await t.pumpAndSettle();
      expect(saved, 'af_heart@0.88');
      expect(t.takeException(), isNull);
    });

    testWidgets('hear your own words: going back to the current voice clears the trial at $size', (t) async {
      final settings = {'config': {'voice': {'kokoroVoice': 'af_heart'}}, 'kokoro': {'installed': true, 'voices': ['af_heart', 'am_michael']}, 'pace': {'current': {'lengthScale': 1.0}}};
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: VoiceTryCard(text: 'Hello there.', settings: settings, hear: (v, sp) async {}, save: (v, sp) async {}))), seeded());
      await t.tap(find.text('Slower'));
      await t.pump();
      expect(find.text('Back to the current voice'), findsOneWidget);
      await t.tap(find.text('Back to the current voice'));
      await t.pump();
      expect(find.text('Trying: not saved yet'), findsNothing);
      expect(find.text('Use this voice'), findsNothing);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('storyboard: shows every part, the total, and whether the length is right at $size', (t) async {
      final scenes = [for (var i = 1; i <= 4; i++) {'id': 's$i', 'narration': 'Part $i says something worth hearing about the topic.', 'visual': {'prompt': 'a picture for part $i'}}];
      Json est(double each) => {'perScene': [for (var i = 1; i <= 4; i++) {'id': 's$i', 'seconds': each}], 'total': each * 4, 'target': [60, 90]};
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StoryboardCard(scenes: scenes, estimate: est(18)))), seeded());
      expect(find.text('Your video at a glance'), findsOneWidget);
      expect(find.text('Length is right'), findsOneWidget);
      expect(find.textContaining('About 1 min 12 s'), findsOneWidget);
      expect(find.textContaining('1 · Opening'), findsOneWidget);
      expect(find.textContaining('Part 1 says'), findsOneWidget);
      expect(t.takeException(), isNull);
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StoryboardCard(key: UniqueKey(), scenes: scenes, estimate: est(8)))), seeded());
      expect(find.text('A little short'), findsOneWidget);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('try a look: trying changes nothing until you tap Use this look; samples follow the look at $size', (t) async {
      final asked = <String>[];
      String? used;
      final styles = [{'id': 'night-lab', 'label': 'Live diagrams', 'blurb': 'Live-drawn diagrams.'}, {'id': 'risograph', 'label': 'Risograph print', 'blurb': 'Two-colour print look.'}];
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: LookTryCard(
        styles: styles, currentId: 'night-lab',
        request: (id, peek) async { asked.add('$id:${peek ? 'peek' : 'make'}'); return peek ? {'state': 'none'} : {'state': 'done', 'key': 'abc', 'type': 'image'}; },
        poll: () async => null, imageUrl: (k) => 'http://127.0.0.1:1/$k.png', onUse: (id) async => used = id))), seeded());
      await t.pumpAndSettle();
      expect(find.text('Pick a look'), findsOneWidget);
      expect(find.text('Live diagrams (current)'), findsOneWidget);
      expect(find.text('Use this look'), findsNothing, reason: 'nothing to keep until another look is picked');
      expect(find.text('No sample yet'), findsOneWidget);
      await t.tap(find.text('Risograph print'));
      await t.pumpAndSettle();
      expect(find.text('Trying: not saved yet'), findsOneWidget);
      expect(find.text('Use this look'), findsOneWidget);
      expect(asked.last, 'risograph:peek', reason: 'choosing a look only checks for an existing sample, it never starts work');
      await t.ensureVisible(find.text('Show my first scene'));
      await t.tap(find.text('Show my first scene'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      expect(asked.last, 'risograph:make');
      expect(used, isNull, reason: 'making a sample never switches the look');
      await t.ensureVisible(find.text('Use this look'));
      await t.tap(find.text('Use this look'));
      await t.pumpAndSettle();
      expect(used, 'risograph');
    });

    testWidgets('try it card: finds an existing sample instantly, shows a plain message while making one, and explains a busy engine at $size', (t) async {
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: TryPreview(
        title: 'Watch a short draft first', help: 'Quick and low quality.', buttonLabel: 'Make a draft', busyLabel: 'Making your draft…', optionKey: 'a',
        request: (peek) async => peek ? {'state': 'done', 'key': 'k1', 'type': 'video'} : throw ApiException('busy', 409),
        poll: () async => null, show: (k, ty) => Text('PLAYING $k $ty')))), seeded());
      await t.pumpAndSettle();
      expect(find.text('PLAYING k1 video'), findsOneWidget, reason: 'an existing sample appears without doing any work');
      expect(find.text('Make a new sample'), findsOneWidget);
      await t.tap(find.text('Make a new sample'));
      await t.pumpAndSettle();
      expect(find.textContaining('Something else is being made right now'), findsOneWidget);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('style catalog filters by category, search, code-drawn and shows loop player at $size', (t) async {
      final cat = {
        'styleCategories': [
          {'id': 'diagrams-process', 'label': 'Diagrams and process'},
          {'id': 'print-illustration', 'label': 'Print and illustration'},
        ],
        'previews': {'installed': true, 'count': 2},
        'artStyles': [
          {
            'id': 'blueprint', 'label': 'Blueprint', 'blurb': 'Engineering drawing.', 'formats': ['explainer'],
            'theme': {'ground': '#0b2a4a', 'ink': '#dff3ff', 'accent': '#ffd166', 'accent2': '#5fd0ff'},
            'swatch': ['#0b2a4a', '#dff3ff', '#ffd166'], 'graphics': 'code', 'hasPreview': true,
            'catalog': {'category': 'diagrams-process', 'tags': ['engineering'], 'engine': 'code'},
          },
          {
            'id': 'risograph', 'label': 'Risograph print', 'blurb': 'Two-colour print.', 'formats': ['explainer'],
            'theme': {'ground': '#f3ecdc', 'ink': '#1f3a93', 'accent': '#ff5a36', 'accent2': '#1f3a93'},
            'swatch': ['#f3ecdc', '#1f3a93', '#ff5a36'], 'hasPreview': true,
            'catalog': {'category': 'print-illustration', 'tags': ['print'], 'engine': 'images'},
          },
        ],
      };
      String? picked = 'blueprint';
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StatefulBuilder(builder: (c, set) =>
          ArtStylePicker(catalog: cat, format: 'explainer', selected: picked, onPick: (id) => set(() => picked = id))))), seeded()..proMode = true);
      expect(find.text('Blueprint'), findsOneWidget);
      expect(find.text('Risograph print'), findsOneWidget);
      await t.tap(find.widgetWithText(FilterChip, 'Diagrams and process'));
      await t.pump();
      expect(find.text('Blueprint'), findsOneWidget);
      expect(find.text('Risograph print'), findsNothing);
      await t.tap(find.text('All'));
      await t.pump();
      expect(find.text('Risograph print'), findsOneWidget);
      await t.tap(find.text('Drawn by code'));
      await t.pump();
      expect(find.text('Risograph print'), findsNothing);
      await t.tap(find.text('Drawn by code'));
      await t.pump();
      await t.enterText(find.byType(TextField), 'two-colour');
      await t.pump();
      expect(find.text('Blueprint'), findsNothing);
      expect(find.text('Risograph print'), findsOneWidget);
      await t.tap(find.byIcon(Icons.play_arrow).first);
      await t.pump();
      expect(find.textContaining('Risograph print'), findsWidgets);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('pictures step shows media folder card, style mode badge and guided video clip card at $size', (t) async {
      final s = seeded()..proMode = true;
      s.project = {
        ...s.project!,
        'artStyle': {'id': 'clean-tech', 'label': 'Clean tech explainer'},
        'videoGuides': {
          's1': {'sceneId': 's1', 'prompt': 'Close-up hands packing gloves in store room, 4s vertical clip', 'durationSeconds': 4, 'aspect': '9:16'},
        },
      };
      await pumpAt(t, size, () => const ProjectScreen(), s);
      final tab = find.textContaining('Pictures').evaluate().isNotEmpty ? find.textContaining('Pictures') : find.text('Pictures');
      await t.tap(tab.last);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Needs pictures'), findsOneWidget);
      expect(find.text('Project media folder'), findsOneWidget);
      await t.ensureVisible(find.text('Project media folder'));
      await t.pumpAndSettle();
      await t.tap(find.text('Project media folder'));
      await t.pumpAndSettle();
      expect(find.text('Match and pin files'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Needs a 4s clip'), 300, scrollable: find.byType(Scrollable).first);
      expect(find.text('Upload clip'), findsOneWidget);
      expect(find.text('Customize this look'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Adjust'), -200, scrollable: find.byType(Scrollable).first);
      await t.ensureVisible(find.text('Adjust'));
      await t.pumpAndSettle();
      await t.tap(find.text('Adjust'));
      await t.pumpAndSettle();
      expect(find.text('Wide 16:9'), findsOneWidget);
      expect(find.text('Save look choices'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('a continuous film says it is drawn and points to the video at $size', (t) async {
      final s = seeded();
      s.project = {
        ...s.project!,
        'pictures': {'engine': 'film', 'film': true, 'filmReady': true, 'imageAI': false, 'scenes': <String, dynamic>{}},
      };
      StepId? went;
      await pumpAt(t, size, () => Scaffold(body: PicturesStep(go: (x) => went = x)), s);
      expect(find.text('Your film is drawn'), findsOneWidget);
      expect(find.text('Draw the pictures'), findsNothing);
      expect(find.textContaining('not drawn yet'), findsNothing);
      await t.ensureVisible(find.text('Go to Video'));
      await t.pumpAndSettle();
      await t.tap(find.text('Go to Video'));
      expect(went, StepId.video);
      expect(t.takeException(), isNull);
    });

    testWidgets('finished pictures say so and lead on, instead of a button that does nothing at $size', (t) async {
      final s = seeded();
      final ids = [for (final sc in ((s.project!['script'] as Json)['scenes'] as List).cast<Json>()) '${sc['id']}'];
      Json drawn() => {'kind': 'drawn', 'canUndo': false, 'outdated': false, 'previewOld': false, 'notes': []};
      s.project = {...s.project!, 'pictures': {'engine': 'scenes', 'film': false, 'imageAI': false, 'scenes': {for (final id in ids) id: drawn()}}};
      StepId? went;
      await pumpAt(t, size, () => Scaffold(body: PicturesStep(go: (x) => went = x)), s);
      expect(find.text('Your pictures are ready'), findsOneWidget);
      await t.tap(find.text('Go to Video'));
      expect(went, StepId.video);
      s.project = {...s.project!, 'timing': null};
      await pumpAt(t, size, () => Scaffold(key: UniqueKey(), body: PicturesStep(go: (x) => went = x)), s);
      await t.tap(find.text('Go to Voice'));
      expect(went, StepId.voice);
      expect(t.takeException(), isNull);
    });

    testWidgets('a script nobody touched is never saved again at $size', (t) async {
      final s = seeded();
      final script = jsonDecode(jsonEncode(s.project!['script'])) as Json;
      final first = ((script['scenes'] as List).first as Json);
      first['narration'] = '${first['narration']} ';
      (first['visual'] as Json)..remove('motion')..['uses'] = <String>[];
      script['title'] = ' ${script['title']}';
      s.project = {...s.project!, 'script': script};
      await pumpAt(t, size, () => const ProjectScreen(), s);
      expect(s.hasEdits, isNotNull);
      expect(s.hasEdits!(), isFalse);
      expect(t.takeException(), isNull);
    });

    testWidgets('a scene opens in its own studio with comments, redraw, undo and full instructions at $size', (t) async {
      final s = seeded()..proMode = true;
      s.project = {
        ...s.project!,
        'pictures': {'engine': 'scenes', 'film': false, 'imageAI': false, 'scenes': {
          's1': {'kind': 'drawn', 'canUndo': true, 'outdated': true, 'previewOld': false, 'notes': [{'id': 'n1', 'text': 'Warmer background', 'done': false}]},
          's2': {'kind': 'upload', 'canUndo': false, 'outdated': false, 'previewOld': false, 'notes': []},
        }},
        'assets': {...(s.project!['assets'] as Json), 's2': {'source': 'upload', 'ext': 'png'}},
      };
      await pumpAt(t, size, () => const SceneStudio(sceneId: 's1'), s);
      expect(find.text('Scene 1 of 6'), findsOneWidget);
      final list = find.byType(Scrollable).first;
      await t.scrollUntilVisible(find.text('Redraw with 1 comment'), 200, scrollable: list);
      expect(find.text('Warmer background'), findsOneWidget);
      expect(find.text('Start over'), findsOneWidget);
      expect(find.text('Undo last change'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Picture idea'), 250, scrollable: list);
      expect(find.text('Full instructions'), findsOneWidget);
      await t.tap(find.byTooltip('Next scene'));
      await t.pump(const Duration(milliseconds: 300));
      // Back to the top: a drag would be taken by whichever text box happens to sit mid-screen.
      t.state<ScrollableState>(find.byType(Scrollable).first).position.jumpTo(0);
      await t.pump();
      await t.scrollUntilVisible(find.text('Draw it instead'), 200, scrollable: find.byType(Scrollable).first);
      await t.scrollUntilVisible(find.text('Remove my file'), 100, scrollable: find.byType(Scrollable).first);
      expect(find.text('Remove my file'), findsOneWidget);
      expect(find.textContaining('cannot edit it'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('sample templates stay first and older looks move to Others at $size', (t) async {
      final theme = {'ground': '#111827', 'ink': '#f8fafc', 'accent': '#38bdf8', 'accent2': '#fbbf24'};
      final cat = {
        'styleCategories': [{'id': 'samples', 'label': 'Sample looks'}],
        'artStyles': [
          {
            'id': 'sample-one', 'label': 'Sample one', 'blurb': 'A sample look.', 'formats': ['explainer'],
            'theme': theme, 'swatch': ['#111827', '#f8fafc', '#38bdf8'], 'graphics': 'code',
            'explainerExample': 'sample-one',
            'catalog': {
              'category': 'samples', 'tags': ['sample'], 'engine': 'code',
              'source': {'origin': 'inspired-by', 'inspiredBy': 'doorlessai/explainer-video', 'method': 'adopted-MIT', 'licence': 'MIT', 'attribution': 'Sample, MIT'},
            },
          },
          {
            'id': 'code-one', 'label': 'Code one', 'blurb': 'A code look.', 'formats': ['explainer'],
            'theme': theme, 'swatch': ['#111827', '#f8fafc', '#38bdf8'], 'graphics': 'code',
            'catalog': {'category': 'samples', 'tags': ['code'], 'engine': 'code'},
          },
          {
            'id': 'old-one', 'label': 'Old one', 'blurb': 'An older look.', 'formats': ['explainer'],
            'theme': theme, 'swatch': ['#111827', '#f8fafc', '#38bdf8'],
          },
        ],
      };
      String? picked = 'sample-one';
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StatefulBuilder(builder: (c, set) =>
          ArtStylePicker(catalog: cat, format: 'explainer', selected: picked, onPick: (id) => set(() => picked = id))))), seeded()..proMode = true);
      expect(find.text('3 styles (Explainer + HyperFrames)'), findsOneWidget);
      expect(find.text('Sample one'), findsOneWidget);
      expect(find.text('Others'), findsNothing);
      expect(find.text('Old one'), findsOneWidget);
      expect(find.text('Explainer'), findsWidgets);
      expect(find.text('HyperFrames'), findsWidgets);
      expect(find.text('Needs pictures'), findsOneWidget);
      expect(find.byType(GridView), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('style catalog virtualizes 100 styles at $size', (t) async {
      final many = List.generate(100, (i) => {
        'id': 'style-$i', 'label': 'Style $i', 'blurb': 'Look $i', 'formats': ['explainer'],
        'theme': {'ground': '#111827', 'ink': '#f8fafc', 'accent': '#38bdf8', 'accent2': '#fbbf24'},
        'swatch': ['#111827', '#f8fafc', '#38bdf8'], 'graphics': 'code',
        'catalog': {'category': 'diagrams-process', 'tags': ['tag-$i'], 'engine': 'code'},
      });
      final cat = {
        'styleCategories': [{'id': 'diagrams-process', 'label': 'Diagrams and process'}],
        'artStyles': many,
      };
      String? picked = 'style-0';
      await pumpAt(t, size, () => Scaffold(body: SingleChildScrollView(child: StatefulBuilder(builder: (c, set) =>
          ArtStylePicker(catalog: cat, format: 'explainer', selected: picked, onPick: (id) => set(() => picked = id))))), seeded()..proMode = true);
      expect(find.byType(GridView), findsOneWidget);
      expect(find.text('Style 0'), findsOneWidget);
      expect(find.text('Style 99'), findsNothing);
      await t.enterText(find.byType(TextField), 'tag-99');
      await t.pump();
      expect(find.text('Style 99'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('script and voice steps manage cast voices and scene dialogue tags at $size', (t) async {
      final s = seeded()..proMode = true;
      s.project = {
        ...s.project!,
        'script': {
          'title': 'GPU Check',
          'format': 'explainer',
          'hook': 'Did NVIDIA lock half your GPU?',
          'cta': 'Follow for more.',
          'cast': [
            {'id': 'max', 'name': 'Max', 'voice': 'male', 'kokoroVoice': 'am_adam'},
            {'id': 'greg', 'name': 'Greg', 'voice': 'male', 'kokoroVoice': 'bm_george'},
          ],
          'scenes': [
            {
              'id': 's1',
              'narration': 'Greg, did they lock it? No, check the spec.',
              'visual': {'prompt': 'Terminal window', 'motion': 'static'},
              'lines': [
                {'speaker': 'max', 'text': 'Greg, did they lock it?'},
                {'speaker': 'greg', 'text': 'No, check the spec.'},
              ],
            },
            {
              'id': 's2',
              'narration': 'FP16 runs full speed while FP32 runs half.',
              'visual': {'prompt': 'Spec sheet', 'motion': 'static'},
            },
          ],
        },
      };
      await pumpAt(t, size, () => const ProjectScreen(), s..proMode = true);
      final scriptTab = find.textContaining('Script').evaluate().isNotEmpty ? find.textContaining('Script') : find.text('Script');
      if (scriptTab.evaluate().isNotEmpty) await t.tap(scriptTab.last);
      await t.pump(const Duration(milliseconds: 300));
      final mainScroll = find.ancestor(of: find.text('Hook & title'), matching: find.byType(Scrollable)).first;
      await t.dragUntilVisible(find.text('Characters & voices'), mainScroll, const Offset(0, -350));
      expect(find.text('2 speakers'), findsOneWidget);
      expect(find.text('Speaker name (max)'), findsOneWidget);
      expect(find.text('Speaker name (greg)'), findsOneWidget);
      expect(find.text('Character / personality'), findsNWidgets(2));
      await t.dragUntilVisible(find.text('Conversation dialogue'), mainScroll, const Offset(0, -350));
      expect(find.text('2 turns'), findsOneWidget);
      await t.dragUntilVisible(find.text('Tag speaker:'), mainScroll, const Offset(0, -350));
      expect(find.text('Split dialogue'), findsOneWidget);
      await t.dragUntilVisible(find.text('Conversation & character options'), mainScroll, const Offset(0, -400));
      await t.ensureVisible(find.text('Conversation & character options'));
      await t.pumpAndSettle();
      expect(find.textContaining('Names on'), findsOneWidget);
      await t.tap(find.text('Conversation & character options'));
      await t.pumpAndSettle();
      await t.ensureVisible(find.text('Max & Greg preset'));
      await t.pumpAndSettle();
      expect(find.text('Call each other by name'), findsOneWidget);
      expect(find.text('Give speakers distinct character'), findsOneWidget);
      expect(find.text('Max & Greg preset'), findsOneWidget);

      final voiceTab = find.text('Voice');
      final targetVoiceTab = size.width > 700 ? voiceTab.first : voiceTab.last;
      await t.ensureVisible(targetVoiceTab);
      await t.tap(targetVoiceTab);
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text('Character voices'), findsOneWidget);
      expect(find.textContaining('Max  (max · 1 line)'), findsOneWidget);
      expect(find.textContaining('Greg  (greg · 1 line)'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('ConversationOptionsCard exposes per-style personalities and traits', (t) async {
    Json? emitted;
    final artStyle = <String, dynamic>{
      'id': 'frosted-terminal-cli',
      'label': 'Frosted Terminal CLI',
      'personalities': [
        {
          'id': 'systems-pair',
          'label': 'Aria & Devon (Benchmarks)',
          'blurb': 'Systems architect and hands-on developer comparing measurements.',
          'dynamicTone': 'nerdy deep-dive dialogue',
          'characters': [
            {'name': 'Devon', 'role': 'male', 'kokoroVoice': 'am_onyx', 'persona': 'hands-on developer'},
            {'name': 'Aria', 'role': 'female', 'kokoroVoice': 'af_sarah', 'persona': 'systems architect'},
          ],
        },
      ],
      'personalityTraits': ['Dry engineering wit', 'Fast startup urgency'],
    };
    await t.binding.setSurfaceSize(const Size(1280, 800));
    addTearDown(() => t.binding.setSurfaceSize(null));
    await t.pumpWidget(MaterialApp(
      theme: AbyssalTheme.build(Brightness.dark),
      home: Scaffold(
        body: SingleChildScrollView(
          child: ConversationOptionsCard(
            value: const {'addressByName': true, 'characterDepth': true},
            artStyle: artStyle,
            kokoroVoices: const ['am_onyx', 'af_sarah'],
            initiallyExpanded: true,
            onChanged: (v) => emitted = v,
          ),
        ),
      ),
    ));
    expect(find.text('Style personality presets for Frosted Terminal CLI'), findsOneWidget);
    await t.tap(find.text('Aria & Devon (Benchmarks)'));
    await t.pumpAndSettle();
    expect(emitted?['presetId'], 'systems-pair');
    expect(emitted?['dynamicTone'], 'nerdy deep-dive dialogue');
    expect((emitted?['characters'] as List).length, 2);
    expect(t.takeException(), isNull);
  });
}

Object? tester(WidgetTester t) => t.takeException();
