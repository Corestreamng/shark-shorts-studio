import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/sample_player.dart';

/// Narration pace: speed, pause between sentences, beat after each scene — with a spoken sample before saving.
class PaceCard extends StatefulWidget {
  const PaceCard({super.key, required this.pace, required this.onSaved, this.engine, this.voice});

  /// The `pace` block of GET /settings: {current, defaults, limits, sample}.
  final Json pace;
  final void Function(Json settings) onSaved;
  final String? engine;
  final String? voice;

  @override
  State<PaceCard> createState() => _PaceCardState();
}

class _Knob {
  const _Knob(this.key, this.label, this.help, this.unit, this.step);
  final String key, label, help, unit;
  final double step;
}

const _knobs = [
  _Knob('lengthScale', 'Speed', 'Higher = slower, more deliberate speech', '×', 0.05),
  _Knob('sentencePause', 'Pause between sentences', 'A breath between thoughts', 's', 0.05),
  _Knob('sceneTail', 'Beat after each scene', 'Lets the picture land before the next line', 's', 0.05),
  _Knob('wordsPerSecond', 'Script word budget', 'Words per second the writer plans for (pauses included)', ' w/s', 0.1),
];

class _PaceCardState extends State<PaceCard> {
  late Map<String, double> v;
  final text = TextEditingController();
  final player = SampleAudioPlayer();
  Json? result;
  bool busy = false;
  int plays = 0;

  Json get _limits => widget.pace['limits'] as Json;
  Map<String, double> _num(Json j) => {for (final k in _knobs) k.key: (j[k.key] as num).toDouble()};

  @override
  void initState() {
    super.initState();
    v = _num(widget.pace['current'] as Json);
  }

  @override
  void dispose() {
    player.dispose();
    text.dispose();
    super.dispose();
  }

  bool get _dirty {
    final cur = _num(widget.pace['current'] as Json);
    return _knobs.any((k) => (cur[k.key]! - v[k.key]!).abs() > 1e-6);
  }

  Future<void> _preview() async {
    final api = Scope.read(context).api!;
    setState(() => busy = true);
    try {
      final r = await api.previewPace(v, text: text.text, engine: widget.engine, voice: widget.voice);
      await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
      if (mounted) setState(() => result = r);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } catch (e) {
      if (mounted) toast(context, 'Could not play the sample: $e', error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _replay() async {
    try {
      await player.replay();
    } catch (e) {
      if (mounted) toast(context, 'Could not replay the sample: $e', error: true);
    }
  }

  Future<void> _save(Json? pace) async {
    final state = Scope.read(context);
    try {
      final r = await state.api!.savePace(pace);
      final p = r['pace'] as Json;
      setState(() => v = _num(p['current'] as Json));
      widget.onSaved(r);
      if (mounted) toast(context, pace == null ? 'Pace reset to the defaults' : 'Pace saved — videos get the new voice timing the next time they are made');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final defaults = _num(widget.pace['defaults'] as Json);
    return Section(
      title: 'Narration pace',
      help: 'How fast the voice speaks and how it breathes. The defaults were measured on a top long-form explainer. Play a sample before saving.',
      trailing: _dirty ? Pill('not saved', color: Palette.warn) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (final k in _knobs) _slider(t, k, defaults[k.key]!),
        const SizedBox(height: 6),
        TextField(
          controller: text,
          maxLines: 2,
          minLines: 1,
          decoration: InputDecoration(labelText: 'Sample sentence (optional)', hintText: '${widget.pace['sample']}'),
        ),
        const SizedBox(height: 10),
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.tonalIcon(
            onPressed: busy ? null : _preview,
            icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.play_arrow),
            label: Text(busy ? 'Voicing…' : 'Play sample'),
          ),
          if (player.canReplay) IconButton(tooltip: 'Replay', onPressed: _replay, icon: const Icon(Icons.replay)),
          FilledButton(onPressed: _dirty ? () => _save(v) : null, child: const Text('Save pace')),
          TextButton(onPressed: () => _save(null), child: const Text('Reset to defaults')),
        ]),
        if (result != null) ...[
          const SizedBox(height: 10),
          Text('${result!['words']} words in ${result!['duration']}s → ${result!['wordsPerSecond']} words/s as it would play in a video', style: t.textTheme.bodySmall),
          if ('${result!['note'] ?? ''}'.isNotEmpty) Text('${result!['note']}', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn)),
        ],
      ]),
    );
  }

  Widget _slider(ThemeData t, _Knob k, double def) {
    final lim = (_limits[k.key] as List).map((x) => (x as num).toDouble()).toList();
    final val = v[k.key]!.clamp(lim[0], lim[1]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Expanded(child: Text(k.label, style: t.textTheme.labelLarge)),
        Text('${val.toStringAsFixed(2)}${k.unit}', style: t.textTheme.labelLarge),
        if ((val - def).abs() > 1e-6) Text('  default ${def.toStringAsFixed(2)}', style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline)),
      ]),
      Slider(
        value: val,
        min: lim[0],
        max: lim[1],
        divisions: ((lim[1] - lim[0]) / k.step).round(),
        label: '${val.toStringAsFixed(2)}${k.unit}',
        semanticFormatterCallback: (x) => '${k.label} ${x.toStringAsFixed(2)}${k.unit}',
        onChanged: (x) => setState(() => v[k.key] = double.parse(x.toStringAsFixed(2))),
      ),
      Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(k.help, style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.outline))),
    ]);
  }
}

/// "af_heart" → "Heart · US female".
String kokoroLabel(String id) {
  const who = {'af': 'US female', 'am': 'US male', 'bf': 'UK female', 'bm': 'UK male', 'ef': 'Spanish female', 'em': 'Spanish male', 'ff': 'French female', 'hf': 'Hindi female', 'hm': 'Hindi male', 'if': 'Italian female', 'im': 'Italian male', 'jf': 'Japanese female', 'jm': 'Japanese male', 'pf': 'Brazilian female', 'pm': 'Brazilian male', 'zf': 'Chinese female', 'zm': 'Chinese male'};
  if (id.startsWith('piper:')) {
    // "piper:en_US-amy-medium": the name, then the accent.
    final p = id.substring(6).split('-');
    final name = p.length > 1 ? p[1].replaceAll('_', ' ') : p[0];
    return '${name[0].toUpperCase()}${name.substring(1)} · ${p[0].replaceAll('_', ' ')}, lighter voice';
  }
  final parts = id.split('_');
  if (parts.length < 2) return id;
  final name = parts.sublist(1).join(' ');
  return '${name[0].toUpperCase()}${name.substring(1)} · ${who[parts[0]] ?? parts[0]}';
}

/// Pick a Kokoro narrator and hear it say the sample at the current pace before saving.
class KokoroVoicePicker extends StatefulWidget {
  const KokoroVoicePicker({super.key, required this.voices, required this.value, required this.onChanged, this.pace, this.engine});
  final List<String> voices;
  final String value;
  final ValueChanged<String> onChanged;
  final Json? pace;
  final String? engine;

  @override
  State<KokoroVoicePicker> createState() => _KokoroVoicePickerState();
}

class _KokoroVoicePickerState extends State<KokoroVoicePicker> {
  final player = SampleAudioPlayer();
  bool busy = false;
  int plays = 0;

  @override
  void dispose() {
    player.dispose();
    super.dispose();
  }

  Future<void> _hear() async {
    final api = Scope.read(context).api!;
    setState(() => busy = true);
    try {
      final r = await api.previewPace(widget.pace ?? {}, voice: widget.value, engine: widget.engine);
      await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
      if (mounted) setState(() {});
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } catch (e) {
      if (mounted) toast(context, 'Could not play the sample: $e', error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final list = widget.voices.contains(widget.value) ? widget.voices : [widget.value, ...widget.voices];
    return Row(children: [
      Expanded(child: DropdownButtonFormField<String>(
        initialValue: widget.value,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Narrator'),
        items: [for (final v in list) DropdownMenuItem(value: v, child: Text(kokoroLabel(v), overflow: TextOverflow.ellipsis))],
        onChanged: (v) { if (v != null) widget.onChanged(v); },
      )),
      const SizedBox(width: 8),
      IconButton.filledTonal(
        tooltip: 'Hear this narrator',
        onPressed: busy ? null : _hear,
        icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.volume_up),
      ),
    ]);
  }
}
