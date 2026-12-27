import 'package:flutter_test/flutter_test.dart';
import 'package:shark_shorts_studio/api.dart';
import 'package:shark_shorts_studio/screens/sheets.dart';
import 'package:shark_shorts_studio/widgets/common.dart';

void main() {
  Json script(String hook, String one, String two) => {
        'hook': hook,
        'scenes': [
          {'id': 's1', 'narration': one, 'visual': {'prompt': 'a'}},
          {'id': 's8', 'narration': two, 'visual': {'prompt': 'b'}},
        ],
      };

  test('only the ticked changes of an AI edit are taken', () {
    final changes = <Json>[
      {'field': 'hook'},
      {'scene': 's1', 'field': 'narration'},
      {'scene': 's8', 'field': 'narration'},
    ];
    final out = takeChanges(script('h', 'one', 'two'), script('H', 'ONE', 'TWO'), changes, {changeKey(changes[1])});
    expect(out['hook'], 'H');
    expect((out['scenes'] as List).map((s) => s['narration']), ['one', 'TWO']);
  });

  test('scenes are numbered by position, not by id', () {
    expect(sceneNo(script('h', 'one', 'two'), 's8'), '2');
    expect(sceneNo(script('h', 'one', 'two'), 'gone'), 'gone');
  });
}
