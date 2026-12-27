import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/main.dart';
import 'package:shark_shorts_studio/saas/account_screen.dart';
import 'package:shark_shorts_studio/saas/saas_api.dart';
import 'package:shark_shorts_studio/saas/welcome_screen.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/theme.dart';

Map<String, dynamic> account({String mode = 'ours'}) => {
      'user': {'email': 'a@example.com', 'name': 'Ann'},
      'ai': {
        'mode': mode, 'provider': null, 'model': null, 'hasKey': false, 'used': 50000, 'allowance': 200000,
        'offer': {'title': 'Use our AI', 'text': 'Nothing to set up.'},
        'providers': [
          for (final id in ['anthropic', 'openai', 'gemini'])
            {'id': id, 'label': id, 'keyUrl': 'https://example.com/$id', 'defaultModel': 'm', 'steps': ['Sign in.', 'Copy the key.']},
        ],
      },
      'storage': {'used': 1048576, 'limit': 524288000},
      'videoDays': 30,
    };

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  AppState hosted(List<String> sent) => AppState(
        service: SaasApi('https://x.test', client: MockClient((r) async {
          sent.add('${r.method} ${r.url.path} ${r.body}');
          if (r.url.path == '/content') return http.Response(jsonEncode({'intro_text': 'Hello creator', 'google': true}), 200);
          if (r.url.path == '/auth/register') return http.Response(jsonEncode({'message': 'Check your email.'}), 200);
          if (r.url.path == '/account') return http.Response(jsonEncode(account()), 200);
          if (r.url.path == '/account/ai') return http.Response(jsonEncode({'error': 'That key was not accepted.'}), 422);
          return http.Response(jsonEncode({'error': 'Wrong email or password.'}), 401);
        })),
      );

  Future<void> show(WidgetTester t, AppState state, Widget screen, Size size) async {
    t.view.physicalSize = size;
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await state.saas!.restore();
    await t.pumpWidget(Scope(state: state, child: MaterialApp(theme: AbyssalTheme.build(Brightness.light), home: screen)));
    await t.pumpAndSettle();
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('sign up and sign in at $size', (t) async {
      final sent = <String>[];
      await show(t, hosted(sent), const WelcomeScreen(), size);
      expect(find.text('Hello creator'), findsOneWidget);
      expect(find.text('Continue with Google'), findsOneWidget);
      expect(find.textContaining('server'), findsNothing);
      await t.enterText(find.widgetWithText(TextField, 'Email'), 'a@example.com');
      await t.enterText(find.widgetWithText(TextField, 'Password'), 'correct horse battery');
      await t.ensureVisible(find.text('Create free account'));
      await t.tap(find.text('Create free account'));
      await t.pumpAndSettle();
      expect(find.text('Check your email.'), findsOneWidget);
      await t.ensureVisible(find.widgetWithText(FilledButton, 'Sign in'));
      await t.tap(find.widgetWithText(FilledButton, 'Sign in'));
      await t.pumpAndSettle();
      expect(find.text('Wrong email or password.'), findsOneWidget);
      expect(t.takeException(), isNull);
    });

    testWidgets('account and guided AI key at $size', (t) async {
      final sent = <String>[];
      final state = hosted(sent)..saas!.token = 'id.secret';
      await show(t, state, const AccountScreen(), size);
      expect(find.textContaining('75% of this month'), findsOneWidget);
      await t.ensureVisible(find.text('Use your own AI account'));
      await t.tap(find.text('Use your own AI account'));
      await t.pumpAndSettle();
      expect(find.text('1. Get your key'), findsOneWidget);
      await t.enterText(find.widgetWithText(TextField, '2. Paste your key here'), 'nope');
      await t.ensureVisible(find.text('3. Check and save'));
      await t.tap(find.text('3. Check and save'));
      await t.pumpAndSettle();
      expect(find.text('That key was not accepted.'), findsOneWidget);
      expect(sent.any((s) => s.startsWith('PUT /account/ai') && s.contains('"mode":"own"')), isTrue);
      await t.scrollUntilVisible(find.text('Delete account'), 200, scrollable: find.byType(Scrollable).first);
      expect(t.takeException(), isNull);
    });
  }

  test('media links name the session and are signed with the read-only key', () {
    final a = Api('https://x.test', 'sid123.secretpart', mediaKey: 'mediakey');
    final u = Uri.parse(a.mediaUrl('/projects/p/video'));
    expect(u.queryParameters['u'], 'sid123');
    expect(u.toString(), isNot(contains('secretpart')));
  });
}
