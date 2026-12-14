import 'dart:async';
import 'package:flutter/material.dart';
import '../api.dart';
import 'common.dart';

/// "Try it": a sample you can make before you commit to anything. It never changes the project.
/// It first looks for a sample that already exists for these choices (instant), and only makes one when asked.
/// The loaders are passed in so the card can be tested without an engine.
class TryPreview extends StatefulWidget {
  const TryPreview({
    super.key,
    required this.title,
    required this.help,
    required this.buttonLabel,
    required this.busyLabel,
    required this.optionKey,
    required this.request,
    required this.poll,
    required this.show,
  });

  final String title, help, buttonLabel, busyLabel;

  /// Changes whenever the choices change (for example the look), so an old sample is never shown for new choices.
  final String optionKey;

  /// peek:true only checks for an existing sample; otherwise it starts one. Returns {state, key, type} or {state: running}.
  final Future<Json> Function(bool peek) request;

  /// The current background job: {state, log, error}.
  final Future<Json?> Function() poll;

  /// How to show a finished sample: (key, type 'image' | 'video').
  final Widget Function(String key, String type) show;

  @override
  State<TryPreview> createState() => _TryPreviewState();
}

class _TryPreviewState extends State<TryPreview> {
  String? key, type, error;
  bool running = false;
  Timer? timer;

  @override
  void initState() {
    super.initState();
    _peek();
  }

  @override
  void didUpdateWidget(TryPreview old) {
    super.didUpdateWidget(old);
    if (old.optionKey != widget.optionKey) {
      timer?.cancel();
      setState(() { key = null; type = null; error = null; running = false; });
      _peek();
    }
  }

  @override
  void dispose() {
    timer?.cancel();
    super.dispose();
  }

  Future<void> _peek() async {
    try {
      final r = await widget.request(true);
      if (mounted && r['state'] == 'done') setState(() { key = '${r['key']}'; type = '${r['type']}'; });
    } on ApiException {
      // no sample yet; the button is still there
    }
  }

  Future<void> _make() async {
    setState(() { running = true; error = null; });
    try {
      final r = await widget.request(false);
      if (r['state'] == 'done') {
        if (mounted) setState(() { key = '${r['key']}'; type = '${r['type']}'; running = false; });
        return;
      }
      timer = Timer.periodic(const Duration(seconds: 2), (_) => _check());
    } on ApiException catch (e) {
      if (mounted) setState(() { running = false; error = e.status == 409 ? 'Something else is being made right now. Try again in a moment.' : e.message; });
    }
  }

  Future<void> _check() async {
    try {
      final j = await widget.poll();
      if (!mounted || j == null || j['state'] == 'running') return;
      timer?.cancel();
      final line = ((j['log'] as List?) ?? const []).cast<String>().lastWhere((l) => l.startsWith('PREVIEW '), orElse: () => '');
      final parts = line.split(' ');
      setState(() {
        running = false;
        if (j['state'] == 'done' && parts.length >= 3) {
          key = parts[1];
          type = parts[2];
        } else {
          error = 'That sample could not be made. ${j['error'] ?? ''}'.trim();
        }
      });
    } on ApiException {
      // keep waiting; the next check tries again
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Section(
      title: widget.title,
      help: widget.help,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Center(child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 260),
          child: AspectRatio(
            aspectRatio: 9 / 16,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Container(
                color: const Color(0xFF050C14),
                child: key != null ? widget.show(key!, type!) : Center(child: Padding(
                  padding: const EdgeInsets.all(20),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Icon(running ? Icons.hourglass_top : Icons.image_outlined, color: t.colorScheme.outline, size: 36),
                    const SizedBox(height: 10),
                    Text(running ? widget.busyLabel : 'No sample yet', textAlign: TextAlign.center, style: t.textTheme.bodySmall),
                  ]),
                )),
              ),
            ),
          ),
        )),
        if (running) const Padding(padding: EdgeInsets.only(top: 10), child: LinearProgressIndicator()),
        const SizedBox(height: 12),
        Center(child: FilledButton.tonalIcon(
          onPressed: running ? null : _make,
          icon: const Icon(Icons.auto_awesome),
          label: Text(key != null ? 'Make a new sample' : widget.buttonLabel),
        )),
        if (error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(error!, style: t.textTheme.bodySmall?.copyWith(color: Palette.bad))),
      ]),
    );
  }
}
