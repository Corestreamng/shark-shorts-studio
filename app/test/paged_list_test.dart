import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shark_shorts_studio/widgets/paged_list.dart';

void main() {
  testWidgets('a list is fetched a page at a time, and searching and filtering ask the service', (t) async {
    final asked = <(int, String, String)>[];
    await t.pumpWidget(MaterialApp(
      home: Scaffold(
        body: SingleChildScrollView(
          child: PagedList(
            items: 'rows',
            hint: 'Search…',
            filters: const [('', 'All'), ('done', 'Done')],
            empty: 'Nothing here.',
            load: (page, search, filter) async {
              asked.add((page, search, filter));
              final all = [for (var i = 1; i <= 5; i++) if ('row $i'.contains(search)) {'n': 'row $i'}];
              return {'rows': all.skip((page - 1) * 2).take(2).toList(), 'total': all.length};
            },
            item: (_, r) => Text('${r['n']}'),
          ),
        ),
      ),
    ));
    await t.pumpAndSettle();
    expect(find.text('row 2'), findsOneWidget);
    expect(find.text('row 3'), findsNothing);
    await t.tap(find.text('Show more (2 of 5)'));
    await t.pumpAndSettle();
    expect(find.text('row 4'), findsOneWidget);
    expect(find.text('row 1'), findsOneWidget, reason: 'the earlier page stays');

    await t.enterText(find.byType(TextField), 'row 5');
    await t.pump(const Duration(milliseconds: 100));
    expect(asked.length, 2, reason: 'waits for a pause in typing');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(asked.last, (1, 'row 5', ''));
    expect(find.text('row 1'), findsNothing);
    expect(find.textContaining('Show more'), findsNothing);

    await t.enterText(find.byType(TextField), 'zzz');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(find.text('Nothing matches.'), findsOneWidget);
    await t.tap(find.text('Done'));
    await t.pumpAndSettle();
    expect(asked.last, (1, 'zzz', 'done'));
  });
}
