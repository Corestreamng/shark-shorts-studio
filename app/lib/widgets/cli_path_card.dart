import 'package:flutter/material.dart';
import '../api.dart';
import 'common.dart';

/// "Command line": add the `shark-shorts-studio-cli` command to this computer's PATH, or take it off again.
/// It adds that one command only (never node, ffmpeg or python), and removing it deletes exactly what was added.
/// The loaders are passed in so the card can be tested without an engine.
class CliPathCard extends StatefulWidget {
  const CliPathCard({super.key, required this.load, required this.add, required this.remove});
  final Future<Json> Function() load;
  final Future<Json> Function() add;
  final Future<Json> Function() remove;

  @override
  State<CliPathCard> createState() => _CliPathCardState();
}

class _CliPathCardState extends State<CliPathCard> {
  Json? st;
  String? error;
  bool busy = false;

  @override
  void initState() {
    super.initState();
    _refresh();
  }

  Future<void> _refresh() async {
    try {
      final r = await widget.load();
      if (mounted) setState(() { st = r; error = null; });
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  Future<void> _run(Future<Json> Function() f, String done) async {
    setState(() { busy = true; error = null; });
    try {
      final r = await f();
      if (!mounted) return;
      setState(() => st = r);
      toast(context, done);
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = st;
    final available = s?['available'] == true;
    final installed = s?['installed'] == true;
    final bySystem = s?['bySystem'] == true;
    final ready = s?['ready'] == true;
    final cmd = '${s?['command'] ?? 'shark-shorts-studio-cli'}';
    return Section(
      title: 'Command line',
      help: 'Use the same engine from a terminal. Adds one command, $cmd, and nothing else: your own node, ffmpeg and python are never touched.',
      trailing: s == null ? null : Pill(
        !available ? 'Not available here' : bySystem ? 'Added by installer' : ready ? 'On PATH' : installed ? 'Needs a new terminal' : 'Not on PATH',
        color: !available ? t.colorScheme.outline : ready ? Palette.ok : Palette.warn,
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (s == null && error == null) const LinearProgressIndicator(),
        if (s != null && !available) Text('${s['reason'] ?? ''}', style: t.textTheme.bodySmall),
        if (available) ...[
          if ('${s?['detail'] ?? ''}'.isNotEmpty) Text('${s?['detail']}', style: t.textTheme.bodySmall),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: SelectableText('$cmd doctor', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
            IconButton(tooltip: 'Copy command', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(context, '$cmd doctor', 'Copied command')),
          ]),
          const SizedBox(height: 8),
          if (!bySystem)
            Align(alignment: Alignment.centerLeft, child: installed
              ? OutlinedButton.icon(onPressed: busy ? null : () => _run(widget.remove, 'Removed from PATH'), icon: const Icon(Icons.link_off), label: const Text('Remove from PATH'))
              : FilledButton.icon(onPressed: busy ? null : () => _run(widget.add, 'Added. Open a new terminal window to use it.'), icon: const Icon(Icons.terminal), label: const Text('Add to PATH'))),
        ],
        if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: t.textTheme.bodySmall?.copyWith(color: Palette.bad))),
      ]),
    );
  }
}
