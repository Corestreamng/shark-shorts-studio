import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import 'common.dart';

const _accents = ['#e3a857', '#ff5a36', '#4cc9ff', '#3ddc97', '#ffd166', '#ff7ab6', '#7fd0e0', '#2b6cb0'];
const _fonts = ['EB Garamond', 'Playfair Display', 'Inter', 'Montserrat', 'Poppins', 'Oswald', 'Archivo Black', 'Lato', 'Nunito'];

Color _hex(String h) => Color(int.parse('ff${h.replaceAll('#', '')}', radix: 16));

/// Plain-language customization panel for the active look (ground, accent colour, frame shape, motion, detail, lettering).
class StyleCustomizeCard extends StatefulWidget {
  const StyleCustomizeCard({super.key});
  @override
  State<StyleCustomizeCard> createState() => _StyleCustomizeCardState();
}

class _StyleCustomizeCardState extends State<StyleCustomizeCard> {
  String mode = 'dark';
  String? accent;
  String font = 'EB Garamond';
  String motion = 'normal';
  String density = 'balanced';
  String aspect = '9:16';
  bool expanded = false;
  bool busy = false;
  String? loadedKey;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return;
    final opts = (p['styleOptions'] as Json?) ?? const {};
    final art = p['artStyle'] as Json?;
    final dir = p['direction'] as Json?;
    final key = '${s.slug}:${art?['id']}:$opts';
    if (key == loadedKey) return;
    loadedKey = key;
    mode = '${opts['mode'] ?? dir?['mode'] ?? 'dark'}';
    accent = opts['accent'] as String?;
    font = '${opts['font'] ?? (art?['theme'] as Json?)?['font'] ?? 'EB Garamond'}';
    if (!_fonts.contains(font)) font = 'EB Garamond';
    motion = '${opts['motionIntensity'] ?? 'normal'}';
    density = '${opts['density'] ?? 'balanced'}';
    aspect = '${opts['aspect'] ?? '9:16'}';
  }

  Future<void> _save({bool reset = false}) async {
    final s = Scope.read(context);
    setState(() => busy = true);
    try {
      await s.api!.setStyles(
        s.slug!,
        styleOptions: reset
            ? null
            : {
                'mode': mode,
                if (accent != null) 'accent': accent,
                'font': font,
                'motionIntensity': motion,
                'density': density,
                'aspect': aspect,
              },
      );
      await s.reload();
      if (mounted) toast(context, reset ? 'Back to the look defaults' : 'Look choices saved');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    return Section(
      title: 'Customize this look',
      help: 'Adjust the background, highlight colour, lettering, movement and frame shape to fit your video.',
      trailing: TextButton(
        onPressed: () => setState(() => expanded = !expanded),
        child: Text(expanded ? 'Hide' : 'Adjust'),
      ),
      child: !expanded
          ? Wrap(spacing: 8, runSpacing: 6, children: [
              Pill(mode == 'light' ? 'Light background' : 'Dark background', color: cs.secondary),
              Pill(aspect == '16:9' ? 'Wide 16:9' : 'Portrait 9:16', color: cs.primary),
              Pill(font, color: cs.tertiary),
            ])
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Background', style: t.textTheme.labelMedium),
              const SizedBox(height: 6),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: const Text('Dark'), selected: mode == 'dark', onSelected: (_) => setState(() => mode = 'dark')),
                ChoiceChip(label: const Text('Light'), selected: mode == 'light', onSelected: (_) => setState(() => mode = 'light')),
              ]),
              const SizedBox(height: 12),
              Text('Frame shape', style: t.textTheme.labelMedium),
              const SizedBox(height: 6),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: const Text('Portrait 9:16'), selected: aspect == '9:16', onSelected: (_) => setState(() => aspect = '9:16')),
                ChoiceChip(label: const Text('Wide 16:9'), selected: aspect == '16:9', onSelected: (_) => setState(() => aspect = '16:9')),
              ]),
              const SizedBox(height: 12),
              Text('Highlight colour', style: t.textTheme.labelMedium),
              const SizedBox(height: 6),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final hex in _accents)
                  InkWell(
                    onTap: () => setState(() => accent = accent == hex ? null : hex),
                    borderRadius: BorderRadius.circular(20),
                    child: Container(
                      width: 28,
                      height: 28,
                      decoration: BoxDecoration(
                        color: _hex(hex),
                        shape: BoxShape.circle,
                        border: Border.all(color: accent == hex ? cs.onSurface : Colors.transparent, width: 3),
                      ),
                    ),
                  ),
              ]),
              const SizedBox(height: 12),
              Text('Movement', style: t.textTheme.labelMedium),
              const SizedBox(height: 6),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: const Text('Calm'), selected: motion == 'calm', onSelected: (_) => setState(() => motion = 'calm')),
                ChoiceChip(label: const Text('Balanced'), selected: motion == 'normal', onSelected: (_) => setState(() => motion = 'normal')),
                ChoiceChip(label: const Text('Lively'), selected: motion == 'energetic', onSelected: (_) => setState(() => motion = 'energetic')),
              ]),
              const SizedBox(height: 12),
              Text('Detail on screen', style: t.textTheme.labelMedium),
              const SizedBox(height: 6),
              Wrap(spacing: 8, children: [
                ChoiceChip(label: const Text('Simple'), selected: density == 'minimal', onSelected: (_) => setState(() => density = 'minimal')),
                ChoiceChip(label: const Text('Balanced'), selected: density == 'balanced', onSelected: (_) => setState(() => density = 'balanced')),
                ChoiceChip(label: const Text('Rich'), selected: density == 'rich', onSelected: (_) => setState(() => density = 'rich')),
              ]),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _fonts.contains(font) ? font : _fonts.first,
                decoration: const InputDecoration(labelText: 'Lettering style', isDense: true),
                items: [for (final f in _fonts) DropdownMenuItem(value: f, child: Text(f))],
                onChanged: (v) { if (v != null) setState(() => font = v); },
              ),
              const SizedBox(height: 14),
              Wrap(spacing: 8, runSpacing: 8, children: [
                FilledButton.tonal(onPressed: busy ? null : () => _save(), child: const Text('Save look choices')),
                TextButton(onPressed: busy ? null : () => _save(reset: true), child: const Text('Reset to defaults')),
              ]),
            ]),
    );
  }
}
