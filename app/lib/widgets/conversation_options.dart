import 'package:flutter/material.dart';
import '../api.dart';
import '../screens/pace_card.dart' show kokoroLabel;

/// Shared controls for conversational character depth, name-calling (on by default), and pre-defined cast personalities.
class ConversationOptionsCard extends StatefulWidget {
  const ConversationOptionsCard({
    super.key,
    required this.value,
    required this.onChanged,
    this.kokoroVoices = const [],
    this.initiallyExpanded = true,
  });

  final Json value;
  final ValueChanged<Json> onChanged;
  final List<String> kokoroVoices;
  final bool initiallyExpanded;

  @override
  State<ConversationOptionsCard> createState() => _ConversationOptionsCardState();
}

class _ConversationOptionsCardState extends State<ConversationOptionsCard> {
  late bool _expanded = widget.initiallyExpanded;

  bool get _byName => widget.value['addressByName'] != false;
  bool get _charDepth => widget.value['characterDepth'] != false;
  List<Json> get _chars => ((widget.value['characters'] as List?) ?? const []).cast<Json>();

  void _emit({bool? byName, bool? charDepth, List<Json>? chars}) {
    final nextChars = (chars ?? _chars).map((c) => Map<String, dynamic>.from(c)).toList();
    widget.onChanged({
      'addressByName': byName ?? _byName,
      'characterDepth': charDepth ?? _charDepth,
      if (nextChars.isNotEmpty) 'characters': nextChars,
    });
  }

  void _applyMaxGreg() {
    _emit(
      byName: true,
      charDepth: true,
      chars: const [
        {'name': 'Max', 'persona': 'curious, fast-talking friend who questions tech hype', 'role': 'male', 'kokoroVoice': 'am_adam'},
        {'name': 'Greg', 'persona': 'calm, witty engineer who explains clearly with dry humor', 'role': 'male', 'kokoroVoice': 'bm_george'},
      ],
    );
  }

  void _addChar() {
    final list = List<Json>.from(_chars);
    final n = list.length + 1;
    list.add({'name': 'Speaker $n', 'persona': '', 'role': n.isOdd ? 'male' : 'female'});
    _emit(chars: list);
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final t = Theme.of(context);
    final chars = _chars;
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
              Text(
                '${_byName ? 'Names on' : 'No names'} · ${_charDepth ? 'Character' : 'Plain'}${chars.isEmpty ? '' : ' · ${chars.length} cast'}',
                style: t.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant),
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
            padding: const EdgeInsets.fromLTRB(14, 4, 14, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 6, children: [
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
