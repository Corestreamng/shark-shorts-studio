import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';

/// Search box and filter chips. The service does the searching and filtering; this only says what is wanted.
class SearchAndFilter extends StatefulWidget {
  const SearchAndFilter({super.key, this.hint, this.filters = const [], required this.filter, required this.onChanged});
  final String? hint;
  final List<(String, String)> filters;
  final String filter;
  final void Function(String search, String filter) onChanged;
  @override
  State<SearchAndFilter> createState() => _SearchAndFilterState();
}

class _SearchAndFilterState extends State<SearchAndFilter> {
  final _text = TextEditingController();
  Timer? _wait;

  @override
  void dispose() {
    _wait?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _typed(String _) {
    setState(() {});
    // Wait for a pause, so each letter is not a request.
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 350), () => widget.onChanged(_text.text.trim(), widget.filter));
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.hint != null)
          TextField(
            controller: _text,
            onChanged: _typed,
            decoration: InputDecoration(
              hintText: widget.hint,
              prefixIcon: const Icon(Icons.search, size: 18),
              isDense: true,
              suffixIcon: _text.text.isEmpty
                  ? null
                  : IconButton(tooltip: 'Clear', icon: const Icon(Icons.close, size: 18), onPressed: () {
                      _wait?.cancel();
                      setState(() => _text.clear());
                      widget.onChanged('', widget.filter);
                    }),
            ),
          ),
        if (widget.filters.isNotEmpty) ...[
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (key, label) in widget.filters)
              ChoiceChip(label: Text(label), selected: widget.filter == key, onSelected: (_) => widget.onChanged(_text.text.trim(), key)),
          ]),
        ],
      ]);
}

/// The button under a list that has more on the service.
class ShowMore extends StatelessWidget {
  const ShowMore({super.key, required this.shown, required this.total, required this.busy, required this.onPressed});
  final int shown, total;
  final bool busy;
  final VoidCallback onPressed;
  @override
  Widget build(BuildContext context) => shown >= total
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 12),
          child: OutlinedButton(onPressed: busy ? null : onPressed, child: Text(busy ? 'One moment…' : 'Show more ($shown of $total)')),
        );
}

/// A list that comes from the service a page at a time, inside a page that already scrolls.
class PagedList extends StatefulWidget {
  const PagedList({super.key, required this.load, required this.items, required this.item, required this.empty, this.header, this.hint, this.filters = const []});
  final Future<Json> Function(int page, String search, String filter) load;

  /// The name of the list in what `load` returns.
  final String items;
  final Widget Function(BuildContext, Json) item;

  /// Said when there is nothing at all. With a search or filter on, it says nothing matches.
  final String empty;
  final Widget Function(Json first)? header;
  final String? hint;
  final List<(String, String)> filters;
  @override
  State<PagedList> createState() => _PagedListState();
}

class _PagedListState extends State<PagedList> {
  List<Json> rows = [];
  Json? first;
  int total = 0, page = 1, asked = 0;
  String search = '', filter = '';
  String? error;
  bool busy = true;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _get(1));
  }

  Future<void> _get(int n) async {
    if (!mounted) return;
    final mine = ++asked;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      final d = await widget.load(n, search, filter);
      // A newer search was typed while this one was on its way.
      if (!mounted || mine != asked) return;
      final got = ((d[widget.items] as List?) ?? const []).cast<Json>();
      setState(() {
        page = n;
        rows = n == 1 ? got : [...rows, ...got];
        total = (d['total'] as num?)?.toInt() ?? rows.length;
        first ??= d;
        busy = false;
      });
    } on ApiException catch (e) {
      if (mounted && mine == asked) setState(() { error = e.message; busy = false; });
    }
  }

  @override
  Widget build(BuildContext context) {
    final narrowed = search.isNotEmpty || filter.isNotEmpty;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (first != null && widget.header != null) widget.header!(first!),
      // Nothing to search when there is nothing at all.
      if (narrowed || rows.isNotEmpty) ...[
        SearchAndFilter(
          hint: widget.hint,
          filters: widget.filters,
          filter: filter,
          onChanged: (q, f) {
            search = q;
            filter = f;
            _get(1);
          },
        ),
        const SizedBox(height: 10),
      ],
      if (error != null) ...[
        Text(error!),
        Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => _get(page), child: const Text('Try again'))),
      ],
      if (rows.isEmpty && busy) const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
      if (rows.isEmpty && !busy && error == null) Text(narrowed ? 'Nothing matches.' : widget.empty),
      for (final r in rows) widget.item(context, r),
      ShowMore(shown: rows.length, total: total, busy: busy, onPressed: () => _get(page + 1)),
    ]);
  }
}
