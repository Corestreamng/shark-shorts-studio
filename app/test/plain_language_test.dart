import 'dart:io';
import 'package:flutter_test/flutter_test.dart';

/// Everything a first-time user reads must be plain: no engine words. Technical detail belongs behind "Details" and in the CLI.
/// Add a file here when it is rewritten in plain language (the older step screens are being moved over one by one).
const plainFiles = [
  'lib/screens/step_guide.dart',
  'lib/widgets/voice_try_card.dart',
];

final banned = RegExp(r'\b(render(ing|ed)?|stale|hash|scene lock|tts|llm|manifest|pipeline|ffmpeg|crf|json|api|token|cache[d]?|engine|stage)\b', caseSensitive: false);

/// String literals that are shown to people (skips identifiers like 'action', keys, and strings used as map keys).
Iterable<String> visibleStrings(String source) sync* {
  // Interpolations like ${a['b']} hold code with their own quotes: drop them so only the words around them are checked.
  final text = source.replaceAll(RegExp(r'\$\{(?:[^{}]|\{[^{}]*\})*\}'), 'X');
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
      for (final s in visibleStrings(src)) {
        expect(banned.hasMatch(s), isFalse, reason: 'technical term in "$s" ($f)');
      }
    });
  }
}
