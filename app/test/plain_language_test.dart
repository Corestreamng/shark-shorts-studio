import 'dart:io';
import 'package:flutter_test/flutter_test.dart';

/// Everything a first-time user reads must be plain: no engine words. Technical detail belongs behind "Details" and in the CLI.
/// Add a file here when it is rewritten in plain language (the older step screens are being moved over one by one).
const plainFiles = [
  'lib/screens/step_guide.dart',
  'lib/widgets/voice_try_card.dart',
  'lib/widgets/storyboard_card.dart',
  'lib/widgets/try_preview.dart',
  'lib/widgets/look_try_card.dart',
  'lib/widgets/style_customize_card.dart',
  'lib/screens/steps/script_step.dart',
  'lib/screens/steps/voice_step.dart',
  'lib/screens/steps/pictures_step.dart',
  'lib/screens/steps/scene_studio.dart',
  'lib/screens/steps/video_step.dart',
  'lib/screens/steps/publish_step.dart',
  'lib/screens/steps/review_card.dart',
  'lib/screens/project_screen.dart',
  'lib/screens/style_picker.dart',
  'lib/screens/sheets.dart',
];

final banned = RegExp(r'\b(render(ing|ed)?|stale|hash|scene lock|tts|llm|manifest|pipeline|ffmpeg|crf|json|api|token|cache[d]?|engine|stage|rebuild(ing)?|build|prompt|variants?)\b', caseSensitive: false);

/// String literals that are shown to people (skips identifiers like 'action', keys, and strings used as map keys).
Iterable<String> visibleStrings(String source) sync* {
  // Interpolations like ${a['b']} hold code with their own quotes: drop them so only the words around them are checked.
  final text = source.replaceAll(RegExp(r'\$\{(?:[^{}]|\{[^{}]*\})*\}'), 'X').replaceAll(RegExp(r'\$[A-Za-z_][A-Za-z0-9_]*'), 'X');
  for (final m in RegExp(r"'((?:[^'\\]|\\.)*)'").allMatches(text)) {
    final s = m.group(1)!;
    final isKey = RegExp(r'^[a-z][A-Za-z0-9_-]*$').hasMatch(s);   // lower-case identifiers: keys and ids, not copy
    if (!isKey && s.contains(' ')) yield s;
  }
}

void main() {
  for (final f in plainFiles) {
    test('plain language: $f has no technical terms in what people read', () {
      final src = File(f).readAsStringSync()
          .split('\n').where((l) => !l.trimLeft().startsWith('//') && !l.trimLeft().startsWith('///') && !l.startsWith('import ')).join('\n');
      final bad = [for (final s in visibleStrings(src)) if (banned.hasMatch(s)) s];
      expect(bad, isEmpty, reason: 'technical terms in $f:\n  ${bad.join('\n  ')}');
    });
  }
}
