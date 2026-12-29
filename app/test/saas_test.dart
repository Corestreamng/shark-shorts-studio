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
import 'package:shark_shorts_studio/saas/settings_pages.dart';
import 'package:shark_shorts_studio/saas/saas_api.dart';
import 'package:shark_shorts_studio/saas/welcome_screen.dart';
import 'package:shark_shorts_studio/state.dart';
import 'package:shark_shorts_studio/theme.dart';
import 'package:shark_shorts_studio/saas/help.dart';
import 'package:shark_shorts_studio/saas/plan_screen.dart';
import 'package:shark_shorts_studio/screens/guide_screen.dart';
import 'package:shark_shorts_studio/screens/project_screen.dart';
import 'package:shark_shorts_studio/version.dart';

Map<String, dynamic> plan({Map<String, dynamic>? subscription}) => {
      'plan': {'code': subscription == null ? 'free' : 'ours-creator', 'name': subscription == null ? 'Free' : 'Creator', 'family': 'ours', 'free': subscription == null},
      'videos': {'used': 2, 'limit': 3, 'extra': 0, 'left': 1},
      'aiPercent': 25, 'aiExtra': false, 'resetsAt': '2027-01-15T12:00:00Z', 'maxSeconds': 60, 'projects': 5, 'videoDays': 7, 'watermark': true,
      'subscription': subscription,
    };

const paidPlan = {'status': 'active', 'period': 'month', 'price': '₦4,500', 'provider': 'paystack', 'card': 'Visa 4081', 'endsAt': '2027-01-15T12:00:00Z', 'cancelAtEnd': false, 'renews': true, 'next': null};

final shop = {
  'currencies': ['NGN', 'USD'],
  'currency': 'NGN',
  'plans': [
    {'code': 'free', 'family': 'ours', 'name': 'Free', 'blurb': '', 'free': true, 'videos': 3, 'tokens': 1, 'maxSeconds': 60, 'watermark': true, 'priority': false, 'prices': <String, dynamic>{}},
    for (final f in ['ours', 'own'])
      {
        'code': '$f-creator', 'family': f, 'name': f == 'ours' ? 'Creator' : 'Own Creator', 'blurb': 'For regular posting', 'free': false, 'videos': 20, 'tokens': 1000, 'maxSeconds': 90, 'watermark': false, 'priority': false,
        'prices': {
          'month': {'NGN': {'amount': 450000, 'text': '₦4,500'}, 'USD': {'amount': 900, 'text': r'$9'}},
          'year': {'NGN': {'amount': 4500000, 'text': '₦45,000'}},
        },
      },
  ],
  'packs': [
    {'id': 1, 'name': '5 more videos', 'videos': 5, 'tokens': 100, 'prices': {'NGN': {'amount': 100000, 'text': '₦1,000'}}},
  ],
};

Map<String, dynamic> account({String mode = 'ours', Map<String, dynamic>? subscription}) => {
      'user': {'email': 'a@example.com', 'name': 'Ann', 'view': 'simple', 'hasPassword': true, 'google': false},
      'notify': {'video': true, 'usage': true},
      'switching': null,
      'unreadSupport': 0,
      'ai': {
        'mode': mode, 'provider': null, 'model': null, 'hasKey': false, 'used': 50000, 'allowance': 200000,
        'offer': {'title': 'Use our AI', 'text': 'Nothing to set up.'},
        'providers': [
          for (final id in ['anthropic', 'openai', 'gemini'])
            {'id': id, 'label': id, 'keyUrl': 'https://example.com/$id', 'defaultModel': 'm', 'steps': ['Sign in.', 'Copy the key.']},
        ],
      },
      'plan': plan(subscription: subscription),
      'billing': {'open': true, 'currency': 'NGN', 'stores': <String>[], 'receipts': subscription == null ? <dynamic>[] : [{'date': '2026-12-15T12:00:00Z', 'item': 'Creator plan, monthly', 'amount': '₦4,500', 'status': 'Paid', 'url': 'https://x.test/receipt/1'}]},
      'storage': {'used': 1048576, 'limit': 524288000},
      'videoDays': 30,
    };

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  AppState hosted(List<String> sent, {Map<String, dynamic>? subscription, String minApp = ''}) => AppState(
        service: SaasApi('https://x.test', client: MockClient((r) async {
          sent.add('${r.method} ${r.url.path} ${r.body}');
          if (r.url.path == '/content') return http.Response(jsonEncode({'intro_text': 'Hello creator', 'google': true, 'min_app_version': minApp}), 200);
          if (r.url.path == '/plans') return http.Response.bytes(utf8.encode(jsonEncode(shop)), 200);
          if (r.url.path == '/billing/checkout') return http.Response(jsonEncode({'done': true, 'message': 'Your plan will renew again.'}), 200);
          if (r.url.path == '/billing/cancel') return http.Response.bytes(utf8.encode(jsonEncode(account(subscription: {...paidPlan, 'cancelAtEnd': true}))), 200);
          if (r.url.path == '/support' && r.method == 'POST') return http.Response('{"ok":true}', 200);
          if (r.url.path == '/auth/register') return http.Response(jsonEncode({'message': 'Check your email.'}), 200);
          if (r.url.path == '/account') return http.Response.bytes(utf8.encode(jsonEncode(account(subscription: subscription))), 200);
          if (r.url.path == '/account/switch' && r.method == 'GET') return http.Response(jsonEncode({'title': 'Change to your own AI', 'points': ['Your videos, scripts and settings stay.'], 'when': 'now', 'due': null, 'needsKey': true, 'button': 'Change now'}), 200);
          if (r.url.path == '/account/switch') return http.Response(jsonEncode({'error': 'That key was not accepted.'}), 422);
          if (r.url.path == '/account/devices') return http.Response(jsonEncode({'devices': [{'name': 'Chrome on Linux', 'current': true}, {'name': 'Android app', 'current': false, 'lastUsed': '2026-12-20T12:00:00Z'}]}), 200);
          if (r.url.path == '/account/storage') return http.Response(jsonEncode({'used': 1048576, 'limit': 524288000, 'videos': [{'slug': 'kettle', 'title': 'How kettles work', 'bytes': 900000}]}), 200);
          if (r.url.path == '/support' && r.method == 'GET') return http.Response(jsonEncode({'messages': [{'text': 'Where is my video?', 'sent': '2026-12-20T12:00:00Z', 'answer': 'On its page.', 'new': true}]}), 200);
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

    testWidgets('settings, and moving to your own AI at $size', (t) async {
      final sent = <String>[];
      final state = hosted(sent)..saas!.token = 'id.secret';
      await show(t, state, const AccountScreen(), size);
      for (final line in ['My videos', 'AI and plan', 'Account', 'Notifications', 'Storage', 'Help and messages']) {
        expect(find.text(line), findsOneWidget, reason: line);
      }
      expect(find.textContaining('Free with our AI'), findsOneWidget);

      await t.tap(find.text('AI and plan'));
      await t.pumpAndSettle();
      expect(find.text('Our AI'), findsOneWidget);
      await t.ensureVisible(find.text('Change to your own AI'));
      await t.tap(find.text('Change to your own AI'));
      await t.pumpAndSettle();
      final list = find.byType(Scrollable).first;
      await t.scrollUntilVisible(find.text('1. Get your key'), 200, scrollable: list);
      await t.scrollUntilVisible(find.widgetWithText(FilledButton, 'Change now'), 200, scrollable: list);
      expect(find.text('Your videos, scripts and settings stay.'), findsOneWidget);
      await t.enterText(find.widgetWithText(TextField, '2. Paste your key here'), 'nope');
      await t.ensureVisible(find.widgetWithText(FilledButton, 'Change now'));
      await t.tap(find.widgetWithText(FilledButton, 'Change now'));
      await t.pumpAndSettle();
      expect(find.text('That key was not accepted.'), findsOneWidget);
      expect(sent.any((s) => s.startsWith('POST /account/switch') && s.contains('"to":"own"') && s.contains('"apiKey":"nope"')), isTrue);
      expect(t.takeException(), isNull);
    });

    testWidgets('account, notifications, storage and messages at $size', (t) async {
      final sent = <String>[];
      final state = hosted(sent)..saas!.token = 'id.secret';
      await show(t, state, const YourAccountScreen(), size);
      final list = find.byType(Scrollable).first;
      await t.scrollUntilVisible(find.text('Sign out everywhere else'), 150, scrollable: list);
      await t.scrollUntilVisible(find.text('Delete account'), 150, scrollable: list);
      await t.tap(find.text('Delete account'));
      await t.pumpAndSettle();
      await t.enterText(find.widgetWithText(TextField, 'Your password'), 'my password');
      await t.tap(find.text('Delete everything'));
      await t.pumpAndSettle();
      expect(sent.any((s) => s.startsWith('DELETE /account') && s.contains('my password')), isTrue);

      await show(t, state, NotificationsScreen(key: UniqueKey()), size);
      await t.tap(find.text('When a video is ready or fails'));
      await t.pumpAndSettle();
      expect(sent.any((s) => s.startsWith('PUT /account ') && s.contains('"notifyVideo":false')), isTrue);
      await show(t, state, StorageScreen(key: UniqueKey()), size);
      expect(find.text('How kettles work'), findsOneWidget);
      await show(t, state, HelpScreen(key: UniqueKey()), size);
      expect(find.text('On its page.'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  for (final size in const [Size(390, 844), Size(1280, 800)]) {
    testWidgets('choose, pay for and cancel a plan at $size', (t) async {
      sellsHere = true;
      addTearDown(() => sellsHere = null);
      final sent = <String>[];
      await show(t, hosted(sent)..saas!.token = 'id.secret', const PlanScreen(want: 'ours-creator', per: 'month'), size);
      expect(find.text('1 video left this month'), findsOneWidget);
      expect(find.text('75% left this month'), findsOneWidget);
      final list = find.byType(Scrollable).first;
      await t.scrollUntilVisible(find.text('Choose Creator'), 200, scrollable: list);
      expect(find.text('₦4,500 a month'), findsOneWidget);
      expect(find.text('Choose Own Creator'), findsNothing);
      await t.ensureVisible(find.text('Choose Creator'));
      await t.pumpAndSettle();
      await t.tap(find.text('Choose Creator'));
      await t.pumpAndSettle();
      expect(sent.any((s) => s.startsWith('POST /billing/checkout') && s.contains('"plan":"ours-creator"') && s.contains('"currency":"NGN"')), isTrue);
      await t.scrollUntilVisible(find.text('5 more videos for ₦1,000'), 200, scrollable: list);
      await t.scrollUntilVisible(find.text('Dollars'), -200, scrollable: list);
      await t.ensureVisible(find.text('Dollars'));
      await t.pumpAndSettle();
      await t.tap(find.text('Dollars'));
      await t.pumpAndSettle();
      expect(find.text(r'$9 a month'), findsOneWidget);
      expect(find.text('5 more videos for ₦1,000'), findsNothing);
      expect(t.takeException(), isNull);

      await show(t, hosted(sent, subscription: paidPlan)..saas!.token = 'id.secret', PlanScreen(key: UniqueKey()), size);
      expect(find.text('₦4,500 a month. Renews on 15 January.'), findsOneWidget);
      await t.tap(find.text('Cancel plan'));
      await t.pumpAndSettle();
      expect(find.textContaining('You keep Creator until 15 January'), findsOneWidget);
      await t.tap(find.widgetWithText(FilledButton, 'Cancel plan'));
      await t.pumpAndSettle();
      expect(find.text('Ends on 15 January. You will not be charged again.'), findsOneWidget);
      expect(find.text('Keep my plan'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }

  testWidgets('the phone app shows the plan without any price or way to pay', (t) async {
    final sent = <String>[];
    await show(t, hosted(sent, subscription: paidPlan)..saas!.token = 'id.secret', const PlanScreen(), const Size(390, 844));
    expect(find.text('Creator'), findsOneWidget);
    expect(find.text('Renews on 15 January.'), findsOneWidget);
    expect(find.textContaining('Choose'), findsNothing);
    expect(find.text('Cancel plan'), findsNothing);
    expect(sent.any((s) => s.contains('/plans')), isFalse);
  });

  testWidgets('a limit is explained once, with the way forward', (t) async {
    final state = hosted([])..saas!.token = 'id.secret';
    await show(t, state, const Scaffold(body: SizedBox()), const Size(390, 844));
    showLimit(t.element(find.byType(SizedBox).first), ApiException('You have made all 3 videos.', 402, {'limit': 'videos'}));
    await t.pumpAndSettle();
    expect(find.text('All videos used this month'), findsOneWidget);
    await t.tap(find.text('See what is left'));
    await t.pumpAndSettle();
    expect(find.byType(PlanScreen), findsOneWidget);
  });

  testWidgets('a failed job says why and offers help, without a log', (t) async {
    final sent = <String>[];
    final state = hosted(sent)..saas!.token = 'id.secret';
    state.api = Api('http://127.0.0.1:1', 't', mediaKey: 'k');
    state.project = jsonDecode(File('test/fixtures/project.json').readAsStringSync()) as Json;
    state.slug = 'kettle';
    state.job = {'id': 1, 'state': 'error', 'stage': 'build', 'error': 'Our AI is very busy right now.', 'log': ['✗ raw engine words']};
    t.view.physicalSize = const Size(390, 844);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(Scope(state: state, child: MaterialApp(theme: AbyssalTheme.build(Brightness.light), home: const ProjectScreen())));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.textContaining('Making your video stopped · Our AI is very busy right now.'), findsOneWidget);
    expect(find.textContaining('raw engine words'), findsNothing);
    expect(find.text('Logs'), findsNothing);
    await t.tap(find.text('Get help'));
    await t.pump(const Duration(milliseconds: 500));
    await t.enterText(find.widgetWithText(TextField, 'What do you need help with?'), 'It stopped');
    await t.tap(find.text('Send message'));
    await t.pump(const Duration(milliseconds: 500));
    expect(sent.any((s) => s.startsWith('POST /support') && s.contains('"slug":"kettle"') && s.contains(appVersion)), isTrue);
    expect(t.takeException(), isNull);
  });

  testWidgets('the hosted guide does not talk about servers', (t) async {
    await show(t, hosted([])..saas!.token = 'id.secret', const GuideScreen(), const Size(390, 844));
    final list = find.byType(Scrollable).first;
    await t.scrollUntilVisible(find.text('Contact support'), 300, scrollable: list);
    expect(find.textContaining('token'), findsNothing);
    expect(find.textContaining('Docker'), findsNothing);
  });

  test('version check: equal to pubspec, asks only older apps to update', () {
    expect(File('pubspec.yaml').readAsStringSync(), contains('version: $appVersion+'));
    expect(isOlderThan('0.5.0', '0.4.0'), isTrue);
    expect(isOlderThan('0.4.0', '0.4.0'), isFalse);
    expect(isOlderThan('0.4', '0.4.1'), isFalse);
    expect(isOlderThan('', '0.4.0'), isFalse);
    expect(isOlderThan('soon', '0.4.0'), isFalse);
    expect(isOlderThan('0.10.0', '0.9.0'), isTrue);
  });

  test('media links name the session and are signed with the read-only key', () {
    final a = Api('https://x.test', 'sid123.secretpart', mediaKey: 'mediakey');
    final u = Uri.parse(a.mediaUrl('/projects/p/video'));
    expect(u.queryParameters['u'], 'sid123');
    expect(u.toString(), isNot(contains('secretpart')));
  });
}
