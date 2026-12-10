import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shark_shorts_studio/main.dart' as app;

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  const geminiKey = String.fromEnvironment('GEMINI_KEY');
  const testUrl = String.fromEnvironment('TEST_URL', defaultValue: 'http://127.0.0.1:8791');
  const testToken = String.fromEnvironment('TEST_TOKEN', defaultValue: 'e2etesttoken1234567890');

  testWidgets('desktop GUI: select Gemini, set key & model, play sample, create short, write & review script', (t) async {
    SharedPreferences.setMockInitialValues({'url': testUrl, 'token': testToken});
    app.main();
    await t.pumpAndSettle(const Duration(seconds: 3));

    if (find.text('Connect').evaluate().isNotEmpty) {
      await t.enterText(find.widgetWithText(TextField, 'Server address'), testUrl);
      await t.enterText(find.widgetWithText(TextField, 'Token'), testToken);
      await t.tap(find.text('Connect'));
      await t.pumpAndSettle(const Duration(seconds: 3));
    }

    expect(find.text('Your shorts').evaluate().isNotEmpty || find.text('Make your first short').evaluate().isNotEmpty, isTrue);

    await t.tap(find.byTooltip('Settings'));
    await t.pumpAndSettle(const Duration(seconds: 2));

    if (geminiKey.isNotEmpty) {
      final gemChip = find.text('Gemini API');
      await t.ensureVisible(gemChip.first);
      await t.pumpAndSettle();
      await t.tap(gemChip.first);
      await t.pumpAndSettle(const Duration(milliseconds: 600));

      // Verify guided Gemini setup appears right away with key field, link button, and save button
      expect(find.text('Get Gemini API key (aistudio.google.com)'), findsOneWidget);

      final keyField = find.widgetWithText(TextField, 'Gemini API key');
      await t.ensureVisible(keyField);
      await t.pumpAndSettle();
      await t.enterText(keyField, geminiKey);
      await t.pump();

      final saveBtn = find.text('Save & use Gemini API');
      await t.ensureVisible(saveBtn);
      await t.pumpAndSettle();
      await t.tap(saveBtn);
      await t.pumpAndSettle(const Duration(seconds: 5));

      await t.ensureVisible(find.textContaining('Using:').first);
      await t.pumpAndSettle();
      expect(find.textContaining('Using: Gemini API'), findsOneWidget);
      expect(find.textContaining('gemini-flash-latest'), findsWidgets);

      // Test Voice "Play sample" on Linux desktop (verifying no UnimplementedError)
      final playBtn = find.text('Play sample');
      await t.scrollUntilVisible(playBtn, 250, scrollable: find.byType(Scrollable).first);
      await t.ensureVisible(playBtn);
      await t.pumpAndSettle();
      await t.tap(playBtn);
      await t.pumpAndSettle(const Duration(seconds: 5));
      await t.ensureVisible(find.textContaining('words/s as it would play in a video'));
      await t.pumpAndSettle();
      expect(find.textContaining('words/s as it would play in a video'), findsOneWidget);
    }

    await t.tap(find.byType(BackButton));
    await t.pumpAndSettle(const Duration(seconds: 1));

    // Create a short from the desktop UI
    await t.tap(find.text('New short').first);
    await t.pumpAndSettle(const Duration(seconds: 2));

    final sheetScroll = find.byType(Scrollable).last;
    final topicField = find.widgetWithText(TextField, 'One clear topic');
    await t.scrollUntilVisible(topicField, 250, scrollable: sheetScroll);
    await t.ensureVisible(topicField);
    await t.pumpAndSettle();
    await t.enterText(topicField, 'How noise-cancelling headphones work');
    await t.pump();

    final createBtn = find.text('Create and start');
    await t.scrollUntilVisible(createBtn, 250, scrollable: sheetScroll);
    await t.ensureVisible(createBtn);
    await t.pumpAndSettle();
    await t.tap(createBtn);
    await t.pumpAndSettle(const Duration(seconds: 2));

    // Write script with live Gemini key
    expect(find.text('Write my script'), findsWidgets);
    await t.tap(find.text('Write my script').first);
    await t.pump(const Duration(milliseconds: 500));

    final scriptDeadline = DateTime.now().add(const Duration(seconds: 90));
    while (DateTime.now().isBefore(scriptDeadline)) {
      await t.pump(const Duration(seconds: 1));
      if (find.text('Hook & title').evaluate().isNotEmpty) break;
      if (find.text('Try writing script again').evaluate().isNotEmpty) {
        fail('Script creation failed cleanly in desktop UI — persistent retry button shown');
      }
    }

    expect(find.text('Hook & title'), findsOneWidget);
    expect(find.text('Review my script'), findsOneWidget);
    expect(t.takeException(), isNull);
  });
}
