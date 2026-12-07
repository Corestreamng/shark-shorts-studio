import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import 'project_screen.dart';

class NewProjectSheet extends StatefulWidget {
  const NewProjectSheet({super.key});
  @override
  State<NewProjectSheet> createState() => _NewProjectSheetState();
}

class _NewProjectSheetState extends State<NewProjectSheet> {
  String format = 'howto';
  final topic = TextEditingController();
  final notes = TextEditingController();
  bool busy = false;

  static const ideas = {
    'howto': ['how to peel garlic in 10 seconds', 'why your phone battery dies fast', 'fold a fitted sheet properly'],
    'animated-story': ['the lighthouse keeper who never slept', 'a robot that learned to laugh', 'the last day of summer'],
    'mythic': ['the ferryman of the silent river', 'the lantern that burned without oil', 'the mountain that listened'],
  };

  Future<void> create() async {
    final s = Scope.read(context);
    if (topic.text.trim().isEmpty) return toast(context, 'Give your short a topic first.', error: true);
    setState(() => busy = true);
    try {
      final p = await s.api!.createProject(format, topic.text.trim(), notes.text.trim().isEmpty ? null : notes.text.trim());
      await s.refreshProjects();
      if (!mounted) return;
      Navigator.pop(context);
      Navigator.push(context, MaterialPageRoute(builder: (_) => const ProjectScreen()));
      await s.open(p['slug'] as String);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(context).viewInsets.bottom + 20),
      child: SingleChildScrollView(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('New short', style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('1 · Pick a format', style: t.textTheme.titleSmall),
          const SizedBox(height: 8),
          for (final f in const ['howto', 'animated-story', 'mythic']) ...[
            _FormatTile(id: f, selected: format == f, onTap: () => setState(() => format = f), blurb: _blurb(f)),
            const SizedBox(height: 8),
          ],
          const SizedBox(height: 8),
          Text('2 · What is it about?', style: t.textTheme.titleSmall),
          const SizedBox(height: 8),
          TextField(controller: topic, autofocus: false, decoration: const InputDecoration(hintText: 'One clear topic'), textInputAction: TextInputAction.next),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 4, children: [
            for (final i in ideas[format]!) ActionChip(label: Text(i, style: const TextStyle(fontSize: 12)), onPressed: () => setState(() => topic.text = i)),
          ]),
          const SizedBox(height: 14),
          TextField(controller: notes, maxLines: 2, decoration: const InputDecoration(labelText: 'Notes for the writer (optional)', hintText: 'tone, audience, things to avoid')),
          const SizedBox(height: 18),
          SizedBox(width: double.infinity, child: FilledButton(onPressed: busy ? null : create, child: busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Create and start'))),
        ]),
      ),
    );
  }

  String _blurb(String f) => switch (f) {
        'howto' => 'Teach one useful thing in 25–50s. Cheapest to make — best place to start.',
        'animated-story' => 'An original illustrated story with a twist ending.',
        _ => 'Cinematic folklore with realistic AI visuals. Needs the AI label on upload.',
      };
}

class _FormatTile extends StatelessWidget {
  const _FormatTile({required this.id, required this.selected, required this.onTap, required this.blurb});
  final String id, blurb;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: selected ? cs.primaryContainer.withValues(alpha: .6) : null,
          border: Border.all(color: selected ? cs.primary : cs.outlineVariant, width: selected ? 2 : 1),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Row(children: [
          Icon(formatIcon(id), color: selected ? cs.primary : cs.onSurfaceVariant),
          const SizedBox(width: 12),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(prettyFormat(id), style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(blurb, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
          ])),
          if (selected) Icon(Icons.check_circle, color: cs.primary),
        ]),
      ),
    );
  }
}
