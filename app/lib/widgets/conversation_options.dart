import 'package:flutter/material.dart';
import '../api.dart';
import '../screens/pace_card.dart' show kokoroLabel;

/// Shared controls for conversational character depth, name-calling (on by default), per-style personality presets, and speakers.
class ConversationOptionsCard extends StatefulWidget {
  const ConversationOptionsCard({
    super.key,
    required this.value,
    required this.onChanged,
    this.artStyle,
    this.kokoroVoices = const [],
    this.initiallyExpanded = true,
  });

  final Json value;
  final ValueChanged<Json> onChanged;
  final Json? artStyle;
  final List<String> kokoroVoices;
  final bool initiallyExpanded;

  @override
  State<ConversationOptionsCard> createState() => _ConversationOptionsCardState();
}

class _ConversationOptionsCardState extends State<ConversationOptionsCard> {
  static const _tones = <String, String>{
    'banter': 'Sharp conversational banter',
    'investigative': 'Investigative debrief',
    'pitch-skeptic': 'Skeptical realist vs specialist',
    'socratic': 'Curious student & mentor',
    'deadpan': 'Dry deadpan irony',
    'documentary': 'Taut editorial narration',
  };

  late bool _expanded = widget.initiallyExpanded;

  bool get _byName => widget.value['addressByName'] != false;
  bool get _charDepth => widget.value['characterDepth'] != false;
  String? get _presetId => (widget.value['presetId'] as String?)?.trim().isNotEmpty == true ? '${widget.value['presetId']}'.trim() : null;
  String? get _dynamicTone => (widget.value['dynamicTone'] as String?)?.trim().isNotEmpty == true ? '${widget.value['dynamicTone']}'.trim() : null;
  List<Json> get _chars => ((widget.value['characters'] as List?) ?? const []).cast<Json>();
  List<Json> get _stylePresets => ((widget.artStyle?['personalities'] as List?) ?? const []).cast<Json>();
  List<String> get _styleTraits => ((widget.artStyle?['personalityTraits'] as List?) ?? const []).cast<String>();

  void _emit({
    bool? byName,
    bool? charDepth,
    String? presetId,
    bool clearPreset = false,
    String? dynamicTone,
    bool clearTone = false,
    List<Json>? chars,
  }) {
    final nextChars = (chars ?? _chars).map((c) => Map<String, dynamic>.from(c)).toList();
    final nextPreset = clearPreset ? null : (presetId ?? _presetId);
    final nextTone = clearTone ? null : (dynamicTone ?? _dynamicTone);
    widget.onChanged({
      'addressByName': byName ?? _byName,
      'characterDepth': charDepth ?? _charDepth,
      if (nextPreset != null && nextPreset.isNotEmpty) 'presetId': nextPreset,
      if (nextTone != null && nextTone.isNotEmpty) 'dynamicTone': nextTone,
      if (nextChars.isNotEmpty) 'characters': nextChars,
    });
  }

  void _applyPreset(Json preset) {
    final chars = ((preset['characters'] as List?) ?? const [])
        .cast<Json>()
        .map((c) => Map<String, dynamic>.from(c))
        .toList();
    _emit(
      byName: chars.length > 1,
      charDepth: true,
      presetId: '${preset['id'] ?? ''}',
      dynamicTone: '${preset['dynamicTone'] ?? ''}',
      clearTone: '${preset['dynamicTone'] ?? ''}'.isEmpty,
      chars: chars,
    );
  }

  void _applyMaxGreg() {
    _emit(
      byName: true,
      charDepth: true,
      presetId: 'max-greg-banter',
      dynamicTone: 'sharp conversational banter with dry technical wit',
      chars: const [
        {'name': 'Max', 'persona': 'curious, fast-talking friend who questions tech hype', 'role': 'male', 'kokoroVoice': 'am_adam'},
        {'name': 'Greg', 'persona': 'calm, witty engineer who explains clearly with dry humor', 'role': 'male', 'kokoroVoice': 'bm_george'},
      ],
    );
  }

  void _applyTrait(String trait) {
    if (_chars.isEmpty) {
      _emit(charDepth: true, dynamicTone: trait);
      return;
    }
    final list = _chars.map((c) => Map<String, dynamic>.from(c)).toList();
    final cur = '${list[0]['persona'] ?? ''}'.trim();
    if (!cur.toLowerCase().contains(trait.toLowerCase())) {
      list[0]['persona'] = cur.isEmpty ? trait : '$cur; $trait';
      _emit(charDepth: true, chars: list);
    }
  }

  void _addChar() {
    final list = List<Json>.from(_chars);
    final n = list.length + 1;
    list.add({'name': 'Speaker $n', 'persona': '', 'role': n.isOdd ? 'male' : 'female'});
    _emit(clearPreset: true, chars: list);
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final t = Theme.of(context);
    final chars = _chars;
    final presets = _stylePresets;
    final traits = _styleTraits;
    final selectedPreset = presets.cast<Json?>().firstWhere((p) => p?['id'] == _presetId, orElse: () => null);
    final presetLabel = selectedPreset?['label']?.toString() ?? _presetId;
    final summaryParts = [
      _byName ? 'Names on' : 'No names',
      _charDepth ? 'Character' : 'Plain',
      ?presetLabel,
      if (chars.isNotEmpty) '${chars.length} cast',
    ];
    return Container(
      decoration: BoxDecoration(
        border: Border.all(color: cs.outlineVariant),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: () => setState(() => _expanded = !_expanded),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            child: Row(children: [
              Icon(Icons.forum_outlined, size: 18, color: cs.primary),
              const SizedBox(width: 8),
              Expanded(child: Text('Conversation & character options', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700))),
              Flexible(
                child: Text(
                  summaryParts.join(' · '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: t.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant),
                ),
              ),
              const SizedBox(width: 4),
              Icon(_expanded ? Icons.expand_less : Icons.expand_more, size: 18),
            ]),
          ),
        ),
        if (_expanded) ...[
          const Divider(height: 1),
          SwitchListTile(
            dense: true,
            value: _byName,
            onChanged: (v) => _emit(byName: v),
            title: const Text('Call each other by name'),
            subtitle: const Text('On by default — speakers use names naturally when relevant (hook, pushback, sign-off), not on every line'),
          ),
          SwitchListTile(
            dense: true,
            value: _charDepth,
            onChanged: (v) => _emit(charDepth: v),
            title: const Text('Give speakers distinct character'),
            subtitle: const Text('Personality, reactions, and banter instead of robotic Q&A'),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(14, 6, 14, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (presets.isNotEmpty) ...[
                Text(
                  'Style personality presets${widget.artStyle?['label'] != null ? ' for ${widget.artStyle!['label']}' : ''}',
                  style: t.textTheme.labelMedium?.copyWith(color: cs.onSurfaceVariant, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Wrap(spacing: 8, runSpacing: 6, children: [
                  for (final p in presets)
                    ChoiceChip(
                      avatar: const Icon(Icons.auto_awesome_outlined, size: 16),
                      label: Text('${p['label']}'),
                      selected: _presetId == p['id'],
                      onSelected: (_) => _applyPreset(p),
                    ),
                ]),
                if (selectedPreset?['blurb'] != null) ...[
                  const SizedBox(height: 6),
                  Text('${selectedPreset!['blurb']}', style: t.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant)),
                ],
                const SizedBox(height: 10),
              ],
              Wrap(spacing: 8, runSpacing: 6, children: [
                if (presets.isEmpty)
                  ActionChip(
                    avatar: const Icon(Icons.group_outlined, size: 16),
                    label: const Text('Max & Greg preset'),
                    onPressed: _applyMaxGreg,
                  ),
                ActionChip(
                  avatar: const Icon(Icons.person_add_alt_1_outlined, size: 16),
                  label: const Text('Add character'),
                  onPressed: _addChar,
                ),
              ]),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                key: ValueKey('tone-$_dynamicTone'),
                initialValue: _tones.containsKey(_dynamicTone) ? _dynamicTone : '',
                isExpanded: true,
                decoration: InputDecoration(
                  isDense: true,
                  labelText: 'Dynamic & delivery vibe',
                  helperText: _dynamicTone != null && !_tones.containsKey(_dynamicTone) ? _dynamicTone : null,
                ),
                items: [
                  const DropdownMenuItem(value: '', child: Text('Style default dynamic')),
                  for (final e in _tones.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis)),
                ],
                onChanged: (v) => _emit(dynamicTone: v == null || v.isEmpty ? null : v, clearTone: v == null || v.isEmpty),
              ),
              if (traits.isNotEmpty) ...[
                const SizedBox(height: 10),
                Text('Personality traits (tap to blend)', style: t.textTheme.labelSmall?.copyWith(color: cs.onSurfaceVariant)),
                const SizedBox(height: 4),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final tr in traits)
                    ActionChip(
                      visualDensity: VisualDensity.compact,
                      label: Text(tr, style: const TextStyle(fontSize: 12)),
                      onPressed: () => _applyTrait(tr),
                    ),
                ]),
              ],
              for (var i = 0; i < chars.length; i++) ...[
                const SizedBox(height: 10),
                _CharacterOptionRow(
                  key: ValueKey('conv_char_$i'),
                  item: chars[i],
                  voices: widget.kokoroVoices,
                  onUpdate: (next) {
                    final list = List<Json>.from(chars);
                    list[i] = next;
                    _emit(chars: list);
                  },
                  onRemove: () {
                    final list = List<Json>.from(chars)..removeAt(i);
                    _emit(chars: list);
                  },
                ),
              ],
            ]),
          ),
        ],
      ]),
    );
  }
}

class _CharacterOptionRow extends StatefulWidget {
  const _CharacterOptionRow({super.key, required this.item, required this.voices, required this.onUpdate, required this.onRemove});
  final Json item;
  final List<String> voices;
  final ValueChanged<Json> onUpdate;
  final VoidCallback onRemove;

  @override
  State<_CharacterOptionRow> createState() => _CharacterOptionRowState();
}

class _CharacterOptionRowState extends State<_CharacterOptionRow> {
  late final name = TextEditingController(text: '${widget.item['name'] ?? ''}');
  late final persona = TextEditingController(text: '${widget.item['persona'] ?? ''}');
  late String role = const ['male', 'female', 'narrator'].contains(widget.item['role']) ? '${widget.item['role']}' : 'male';
  late String kokoro = '${widget.item['kokoroVoice'] ?? ''}';

  @override
  void didUpdateWidget(covariant _CharacterOptionRow oldWidget) {
    super.didUpdateWidget(oldWidget);
    final nextName = '${widget.item['name'] ?? ''}';
    final nextPersona = '${widget.item['persona'] ?? ''}';
    final nextRole = const ['male', 'female', 'narrator'].contains(widget.item['role']) ? '${widget.item['role']}' : 'male';
    final nextKokoro = '${widget.item['kokoroVoice'] ?? ''}';
    if (nextName != name.text) {
      name.value = TextEditingValue(text: nextName, selection: TextSelection.collapsed(offset: nextName.length));
    }
    if (nextPersona != persona.text) {
      persona.value = TextEditingValue(text: nextPersona, selection: TextSelection.collapsed(offset: nextPersona.length));
    }
    role = nextRole;
    kokoro = nextKokoro;
  }

  @override
  void dispose() {
    name.dispose();
    persona.dispose();
    super.dispose();
  }

  void _commit() {
    widget.onUpdate({
      'name': name.text.trim().isEmpty ? 'Speaker' : name.text.trim(),
      if (persona.text.trim().isNotEmpty) 'persona': persona.text.trim(),
      'role': role,
      if (kokoro.isNotEmpty) 'kokoroVoice': kokoro,
    });
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final vList = kokoro.isNotEmpty && !widget.voices.contains(kokoro) ? [kokoro, ...widget.voices] : widget.voices;
    return Container(
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: cs.surfaceContainerLowest,
        border: Border.all(color: cs.outlineVariant),
        borderRadius: BorderRadius.circular(10),
      ),
      child: Column(children: [
        Row(children: [
          Expanded(
            flex: 2,
            child: TextField(
              controller: name,
              decoration: const InputDecoration(isDense: true, labelText: 'Character name'),
              onChanged: (_) => _commit(),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            flex: 2,
            child: DropdownButtonFormField<String>(
              initialValue: kokoro,
              isExpanded: true,
              decoration: const InputDecoration(isDense: true, labelText: 'Voice'),
              items: [
                const DropdownMenuItem(value: '', child: Text('Auto', overflow: TextOverflow.ellipsis)),
                for (final v in vList) DropdownMenuItem(value: v, child: Text(kokoroLabel(v), overflow: TextOverflow.ellipsis)),
              ],
              onChanged: (v) {
                if (v != null) {
                  setState(() => kokoro = v);
                  _commit();
                }
              },
            ),
          ),
          IconButton(tooltip: 'Remove', onPressed: widget.onRemove, icon: const Icon(Icons.close, size: 18)),
        ]),
        const SizedBox(height: 8),
        TextField(
          controller: persona,
          decoration: const InputDecoration(
            isDense: true,
            labelText: 'Character / personality',
            hintText: 'e.g. skeptical, fast-talking gamer or calm, witty engineer',
          ),
          onChanged: (_) => _commit(),
        ),
      ]),
    );
  }
}
