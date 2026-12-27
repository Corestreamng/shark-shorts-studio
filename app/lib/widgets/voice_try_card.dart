import 'package:flutter/material.dart';
import '../api.dart';
import '../screens/pace_card.dart' show kokoroLabel;
import 'common.dart';

/// The first couple of sentences of the script, which is what the person hears when they try a voice.
String firstLines(String narration, {int maxChars = 220}) {
  final t = narration.replaceAll(RegExp(r'\s+'), ' ').trim();
  if (t.length <= maxChars) return t;
  final cut = t.substring(0, maxChars);
  final end = cut.lastIndexOf(RegExp(r'[.!?]'));
  return end > 60 ? cut.substring(0, end + 1) : '${cut.trimRight()}…';
}

/// "Hear your own words": pick a narrator and a speed, listen to YOUR script (or type something), and only keep it
/// if you like it.
/// Trying never changes the project; nothing is saved until the person taps "Use this voice".
class VoiceTryCard extends StatefulWidget {
  const VoiceTryCard({super.key, required this.text, required this.settings, required this.hear, required this.save, this.onSaved, this.current, this.currentSpeed, this.saveForVideo, this.savePauses, this.allowUsual = false});

  /// Keep the pauses; without it the pause controls are not shown.
  final Future<void> Function(Map<String, double> pace)? savePauses;
  /// Offer "the usual voice" (no choice of one's own) in the list.
  final bool allowUsual;

  /// The narrator this video uses now, when it differs from the studio-wide one.
  final String? current;
  final double? currentSpeed;
  /// Keep the choice for this video only.
  final Future<void> Function(String voice, double speed)? saveForVideo;

  /// What to say first (first lines of the script); the person can type something else.
  final String text;

  /// GET /settings: config, kokoro {installed, voices}, pace {current}.
  final Json settings;

  /// Make and play a sample: (voice, speed multiplier, words, pauses), or throws ApiException.
  final Future<void> Function(String voice, double speed, String words, Map<String, double> pauses) hear;

  /// Keep the choice: (voice, speed multiplier).
  final Future<void> Function(String voice, double speed) save;
  final VoidCallback? onSaved;

  @override
  State<VoiceTryCard> createState() => _VoiceTryCardState();
}

const _speeds = [('Slower', 1.15), ('Natural', 1.0), ('Faster', 0.88)];

class _VoiceTryCardState extends State<VoiceTryCard> {
  late String voice, saved;
  late double speed, savedSpeed;
  bool busy = false, hasHeard = false;
  late final words = TextEditingController(text: widget.text);
  late Map<String, double> pauses = _keptPauses(), savedPauses = _keptPauses();

  static const _pauseLabels = {'sentencePause': 'Pause between sentences', 'sceneTail': 'Beat after each scene'};

  Map<String, double> _keptPauses() {
    final cur = ((widget.settings['pace'] as Json?)?['current'] as Json?) ?? const {};
    return {for (final k in _pauseLabels.keys) if (cur[k] is num) k: (cur[k] as num).toDouble()};
  }

  bool get pausesChanged => pauses.entries.any((e) => (e.value - savedPauses[e.key]!).abs() > 1e-6);

  @override
  void dispose() {
    words.dispose();
    super.dispose();
  }

  List<String> get voices => (((widget.settings['kokoro'] as Json?)?['voices'] as List?) ?? const []).cast<String>();

  @override
  void initState() {
    super.initState();
    saved = widget.current ?? (widget.allowUsual ? '' : '${((widget.settings['config'] as Json?)?['voice'] as Json?)?['kokoroVoice'] ?? 'af_heart'}');
    voice = saved;
    savedSpeed = _speeds.map((s) => s.$2).firstWhere((v) => v == widget.currentSpeed, orElse: () => 1.0);
    speed = savedSpeed;
  }

  bool get changed => voice != saved || speed != savedSpeed;

  Future<void> _hear() async {
    setState(() => busy = true);
    try {
      await widget.hear(voice, speed, words.text.trim().isEmpty ? widget.text : words.text.trim(), pauses);
      if (mounted) setState(() => hasHeard = true);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } catch (e) {
      if (mounted) toast(context, 'Could not play that. $e', error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _use({bool everywhere = true}) async {
    setState(() => busy = true);
    try {
      if (everywhere) {
        await widget.save(voice, speed);
      } else {
        await widget.saveForVideo!(voice, speed);
      }
      if (mounted) {
        setState(() {
          saved = voice;
          savedSpeed = speed;
        });
        toast(context, widget.allowUsual ? 'Saved. Your next video starts with this voice.' : 'Saved. Your narration will be recorded again with this voice.');
      }
      widget.onSaved?.call();
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> _keepPauses() async {
    setState(() => busy = true);
    try {
      await widget.savePauses!(pauses);
      if (mounted) {
        setState(() => savedPauses = {...pauses});
        toast(context, 'Saved. Videos recorded from now on use these pauses.');
      }
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget _pause(ThemeData t, String key) {
    final lim = ((((widget.settings['pace'] as Json?)?['limits'] as Json?)?[key] as List?) ?? const [0, 1.5]).map((x) => (x as num).toDouble()).toList();
    final v = pauses[key]!.clamp(lim[0], lim[1]).toDouble();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [Expanded(child: Text(_pauseLabels[key]!, style: t.textTheme.labelLarge)), Text('${v.toStringAsFixed(2)} s', style: t.textTheme.labelLarge)]),
      Slider(
        value: v,
        min: lim[0],
        max: lim[1],
        divisions: ((lim[1] - lim[0]) / 0.05).round(),
        semanticFormatterCallback: (x) => '${_pauseLabels[key]} ${x.toStringAsFixed(2)} seconds',
        onChanged: busy ? null : (x) => setState(() => pauses = {...pauses, key: double.parse(x.toStringAsFixed(2))}),
      ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final list = [if (widget.allowUsual) '', if (voice.isNotEmpty && !voices.contains(voice)) voice, ...voices];
    return Section(
      title: widget.allowUsual ? 'Your narrator' : 'Hear your own words',
      help: widget.allowUsual
          ? 'Try voices and speeds. "Use this voice" makes it the narrator of each new video.'
          : widget.saveForVideo == null ? 'Try voices and speeds on your script. "Use this voice" makes it the narrator for all your videos.' : 'Try voices and speeds on your script. Nothing changes until you choose.',
      trailing: changed ? Pill('Trying: not saved yet', color: Palette.warn) : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        TextField(controller: words, minLines: 2, maxLines: 4, maxLength: 400, decoration: const InputDecoration(labelText: 'Words to hear')),
        const SizedBox(height: 12),
        DropdownButtonFormField<String>(
          initialValue: voice,
          isExpanded: true,
          decoration: const InputDecoration(labelText: 'Narrator'),
          items: [for (final v in list) DropdownMenuItem(value: v, child: Text(v.isEmpty ? 'The usual voice' : kokoroLabel(v), overflow: TextOverflow.ellipsis))],
          onChanged: busy ? null : (v) { if (v != null) setState(() => voice = v); },
        ),
        const SizedBox(height: 12),
        Text('Speed', style: t.textTheme.labelLarge),
        const SizedBox(height: 6),
        SegmentedButton<double>(
          segments: [for (final s in _speeds) ButtonSegment(value: s.$2, label: Text(s.$1))],
          selected: {speed},
          onSelectionChanged: busy ? null : (v) => setState(() => speed = v.first),
          showSelectedIcon: false,
        ),
        const SizedBox(height: 14),
        if (widget.savePauses != null && pauses.length == _pauseLabels.length) ...[
          for (final k in _pauseLabels.keys) _pause(t, k),
          if (pausesChanged) Align(alignment: Alignment.centerLeft, child: OutlinedButton(onPressed: busy ? null : _keepPauses, child: const Text('Keep these pauses'))),
          const SizedBox(height: 10),
        ],
        Wrap(spacing: 10, runSpacing: 8, children: [
          FilledButton.tonalIcon(
            onPressed: busy ? null : _hear,
            icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.play_arrow),
            label: Text(busy ? 'One moment…' : hasHeard ? 'Hear it again' : 'Hear it'),
          ),
          if (changed)
            FilledButton(onPressed: busy ? null : () => _use(everywhere: widget.saveForVideo == null), child: const Text('Use this voice')),
          if (changed && widget.saveForVideo != null)
            OutlinedButton(onPressed: busy ? null : _use, child: const Text('Make it my default')),
          if (changed)
            TextButton(onPressed: busy ? null : () => setState(() { voice = saved; speed = savedSpeed; }), child: const Text('Back to the current voice')),
        ]),
      ]),
    );
  }
}
