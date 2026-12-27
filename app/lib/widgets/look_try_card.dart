import 'package:flutter/material.dart';
import '../api.dart';
import 'common.dart';
import 'try_preview.dart';

/// "Try a look on your script": pick a look, see your own first scene drawn in it, and only switch if you like it.
/// Trying never changes the project; "Use this look" is the only thing that does.
class LookTryCard extends StatefulWidget {
  const LookTryCard({super.key, required this.styles, required this.currentId, required this.request, required this.poll, required this.imageUrl, required this.onUse});

  /// Looks available for this kind of video: [{id, label, blurb}].
  final List<Json> styles;
  final String currentId;
  final Future<Json> Function(String styleId, bool peek) request;
  final Future<Json?> Function() poll;
  final String Function(String key) imageUrl;
  final Future<void> Function(String styleId) onUse;

  @override
  State<LookTryCard> createState() => _LookTryCardState();
}

class _LookTryCardState extends State<LookTryCard> {
  late String selected = widget.currentId;
  bool saving = false;

  Future<void> _use() async {
    setState(() => saving = true);
    try {
      await widget.onUse(selected);
      if (mounted) toast(context, 'Look changed. The pictures will be drawn again in this look.');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final changed = selected != widget.currentId;
    final blurb = widget.styles.where((s) => s['id'] == selected).map((s) => '${s['blurb'] ?? ''}').firstOrNull ?? '';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Section(
        title: 'Pick a look',
        help: 'Tap a look, then make a sample to see your own first scene in it. Nothing changes until you tap "Use this look".',
        trailing: changed ? Pill('Trying: not saved yet', color: Palette.warn) : null,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          // A handful of looks fit as chips; a long catalog is easier to search.
          if (widget.styles.length > 12)
            DropdownMenu<String>(
              initialSelection: selected,
              enableFilter: true,
              requestFocusOnTap: true,
              menuHeight: 320,
              width: 320,
              label: const Text('Search looks'),
              onSelected: (v) { if (v != null) setState(() => selected = v); },
              dropdownMenuEntries: [for (final s in widget.styles) DropdownMenuEntry(value: '${s['id']}', label: '${s['label']}')],
            )
          else
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final s in widget.styles)
              ChoiceChip(
                label: Text('${s['label']}${s['id'] == widget.currentId ? ' (current)' : ''}'),
                selected: selected == s['id'],
                onSelected: (_) => setState(() => selected = '${s['id']}'),
              ),
          ]),
          if (blurb.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(blurb, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant))),
          if (changed) Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              FilledButton(onPressed: saving ? null : _use, child: const Text('Use this look')),
              TextButton(onPressed: saving ? null : () => setState(() => selected = widget.currentId), child: const Text('Back to the current look')),
            ]),
          ),
        ]),
      ),
      TryPreview(
        title: 'See it on your script',
        help: 'A picture of your first scene, drawn in this look. It takes about a minute and costs nothing extra to look at.',
        buttonLabel: 'Show my first scene',
        busyLabel: 'Drawing your first scene…',
        optionKey: selected,
        request: (peek) => widget.request(selected, peek),
        poll: widget.poll,
        show: (key, type) => Image.network(widget.imageUrl(key), fit: BoxFit.cover, errorBuilder: (_, _, _) => const Center(child: Icon(Icons.broken_image_outlined))),
      ),
    ]);
  }
}
