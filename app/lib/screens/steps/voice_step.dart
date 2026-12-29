import 'dart:convert';
import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../state.dart';
import '../../widgets/common.dart';
import '../sheets.dart';
import '../project_screen.dart';
import '../step_guide.dart';
import '../settings_screen.dart';
import '../../saas/settings_pages.dart' show MyVideosScreen;
import '../pace_card.dart' show kokoroLabel;
import '../../widgets/sample_player.dart';
import '../../widgets/voice_try_card.dart';

const _voicePalette = [Color(0xFFFB7185), Color(0xFF4ADE80), Color(0xFF38BDF8), Color(0xFFFBBF24)];

class VoiceStep extends StatefulWidget {
  const VoiceStep({super.key, required this.go});
  final void Function(StepId) go;
  @override
  State<VoiceStep> createState() => _VoiceStepState();
}

class _VoiceStepState extends State<VoiceStep> {
  final player = SampleAudioPlayer();
  Json? settings;
  String? settingsError;
  int plays = 0;
  String? hearingSpeaker;
  bool savingCast = false;

  void go(StepId s) => widget.go(s);

  @override
  void initState() {
    super.initState();
    _loadSettings();
  }

  @override
  void dispose() {
    player.dispose();
    super.dispose();
  }

  Future<void> _loadSettings() async {
    try {
      final r = await Scope.read(context).api!.settings();
      if (mounted) setState(() { settings = r; settingsError = null; });
    } on ApiException catch (e) {
      if (mounted) setState(() => settingsError = e.message);
    }
  }

  Future<void> _hearCast(AppState s, Json script, Json member) async {
    final api = s.api;
    if (api == null || s.slug == null) return;
    final sid = '${member['id']}';
    setState(() => hearingSpeaker = sid);
    try {
      final sample = ((script['scenes'] as List).cast<Json>())
          .expand((sc) => ((sc['lines'] as List?) ?? const []).cast<Json>())
          .where((l) => l['speaker'] == sid)
          .map((l) => '${l['text'] ?? ''}'.trim())
          .firstOrNull;
      final r = await api.previewCastVoice(s.slug!, sid, voice: member['kokoroVoice'] as String?, text: sample);
      await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => hearingSpeaker = null);
    }
  }

  Future<void> _setCastVoice(AppState s, Json script, String speakerId, String? kokoroVoice) async {
    final api = s.api;
    if (api == null || s.slug == null) return;
    setState(() => savingCast = true);
    try {
      await s.flushEdits();
      final next = jsonDecode(jsonEncode(s.project!['script'] ?? script)) as Json;
      final cast = ((next['cast'] as List?) ?? const []).cast<Json>();
      for (final c in cast) {
        if (c['id'] == speakerId) {
          if (kokoroVoice == null || kokoroVoice.isEmpty) { c.remove('kokoroVoice'); } else { c['kokoroVoice'] = kokoroVoice; }
        }
      }
      await api.saveScript(s.slug!, next, 'voice for $speakerId');
      await s.reload();
      if (mounted) toast(context, 'Updated voice for $speakerId');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => savingCast = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final p = s.project;
    if (p == null) return const SizedBox.shrink();
    final t = Theme.of(context);
    final script = p['script'] as Json?;
    final timing = p['timing'] as Json?;
    // The hosted service's health says "auto"; the settings say which engine that turned out to be.
    final tts = '${((settings?['config'] as Json?)?['providers'] as Json?)?['tts'] ?? ((s.health?['doctor'] as Json?)?['resolved'] as Json?)?['tts'] ?? ''}';
    final fmt = p['format'] as Json;
    final range = (fmt['targetSeconds'] as List).cast<num>();
    final total = (timing?['total'] as num?)?.toDouble();
    Json? node(String id) => s.nodes.cast<Json?>().firstWhere((n) => n!['id'] == id, orElse: () => null);
    final ids = [for (final sc in ((script?['scenes'] as List?) ?? const []).cast<Json>()) '${sc['id']}'];
    final waiting = ids.where((id) => node('voice:$id')?['status'] != 'fresh').toList();
    // One reason shared by every waiting line is said once, above the list.
    final reasons = {for (final id in waiting) ((node('voice:$id')?['reasons'] as List?)?.join(' ') ?? 'Not recorded yet')};
    final shared = waiting.length > 1 && reasons.length == 1 ? reasons.first : null;
    // A measured length only means something while the recording matches the script.
    final current = waiting.isEmpty && total != null;

    return ListView(padding: const EdgeInsets.only(bottom: 40), children: [
      Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        StepGuide(step: StepId.voice, go: go, checklist: false),
        const SizedBox(height: 10),
        if (settingsError != null) ...[
          Section(
            title: 'Voice preview unavailable',
            trailing: const Pill('error', color: Palette.bad),
            child: Row(children: [
              Expanded(child: Text(settingsError!, style: t.textTheme.bodySmall)),
              const SizedBox(width: 8),
              OutlinedButton.icon(onPressed: _loadSettings, icon: const Icon(Icons.refresh, size: 16), label: const Text('Retry')),
            ]),
          ),
          const SizedBox(height: 10),
        ],
        if (script != null && ((script['cast'] as List?) ?? const []).isNotEmpty) ...[
          _CastVoicesCard(
            script: script,
            voices: (((settings?['kokoro'] as Json?)?['voices'] as List?) ?? const []).cast<String>(),
            hearingId: hearingSpeaker,
            busy: savingCast || s.busy,
            onHear: (m) => _hearCast(s, script, m),
            onVoice: (id, v) => _setCastVoice(s, script, id, v),
          ),
          const SizedBox(height: 14),
        ],
        if (script != null && settings != null && ((settings!['kokoro'] as Json?)?['installed'] == true) && tts == 'kokoro') ...[
          VoiceTryCard(
            key: ValueKey('try-${settings!['config']?['voice']?['kokoroVoice']}-${(p['brief'] as Json?)?['kokoroVoice']}'),
            current: (p['brief'] as Json?)?['kokoroVoice'] as String?,
            currentSpeed: ((p['brief'] as Json?)?['voiceSpeed'] as num?)?.toDouble(),
            saveForVideo: (voice, speed) async {
              await s.api!.setNarrator(s.slug!, voice, speed);
              await s.reload();
            },
            text: firstLines(((script['scenes'] as List).cast<Json>().take(2).map((x) => '${x['narration']}')).join(' ')),
            settings: settings!,
            savePauses: (pauses) async {
              final cur = ((settings!['pace'] as Json?)?['current'] as Json?) ?? const {};
              await s.api!.savePace({...cur, ...pauses});
              await _loadSettings();
              await s.reload();
            },
            hear: (voice, speed, words, pauses) async {
              final api = s.api!;
              final cur = ((settings!['pace'] as Json?)?['current'] as Json?) ?? const {};
              final pace = {...cur, ...pauses, 'lengthScale': ((cur['lengthScale'] as num?) ?? 1.0).toDouble() * speed};
              final r = await api.previewPace(pace, text: words, voice: voice, engine: 'kokoro');
              await player.playUrl(api.mediaUrl('${r['audio']}', ++plays));
            },
            save: (voice, speed) async {
              final api = s.api!;
              if (s.isSaas) {
                // The service keeps what each new video starts with, and nothing else about the engine.
                await api.saveSettings({'newVideo': {'kokoroVoice': voice, 'voiceSpeed': speed}});
                await api.setNarrator(s.slug!, voice, speed);
                await _loadSettings();
                await s.reload();
                return;
              }
              await api.saveSettings({'providers': {'tts': 'kokoro'}, 'voice': {'kokoroVoice': voice}});
              if ((p['brief'] as Json?)?['kokoroVoice'] != null) await api.setNarrator(s.slug!, null);
              if (speed != 1.0) {
                final cur = ((settings!['pace'] as Json?)?['current'] as Json?) ?? const {};
                await api.savePace({...cur, 'lengthScale': ((cur['lengthScale'] as num?) ?? 1.0).toDouble() * speed});
              }
              await _loadSettings();
              await s.reload();
            },
          ),
          const SizedBox(height: 14),
        ],
        if (script == null)
          const Section(title: 'Voice', help: 'Write the script first, then the narration is spoken scene by scene.', child: SizedBox.shrink())
        else ...[
          Section(
            title: 'Narration',
            help: 'Each part is recorded on its own. Change one line and only that part is recorded again.',
            trailing: !current ? null : Pill('${total.toStringAsFixed(1)}s', color: total >= range[0] * 0.9 && total <= range[1] * 1.1 ? Palette.ok : Palette.warn),
            child: Column(children: [
              if (tts == 'silent')
                _Warn('No voice is selected, so the video would be silent.', action: 'Choose voice', onTap: () => Navigator.push(context, MaterialPageRoute(builder: (_) => s.isSaas ? const MyVideosScreen() : const SettingsScreen()))),
              if (current && (total < range[0] * 0.9 || total > range[1] * 1.1))
                _Warn(
                  'Length ${total.toStringAsFixed(0)}s is outside the ${range[0]}–${range[1]}s best range for this kind of video.',
                  action: total > range[1] ? 'Shorten it' : 'Lengthen it',
                  onTap: () => showSheet(context, (_) => ReviseSheet(
                        allowGlobal: true,
                        title: total > range[1] ? 'Shorten the script' : 'Lengthen the script',
                        initial: '${total > range[1] ? 'Shorten' : 'Lengthen'} the spoken lines so the whole video runs about ${((range[0] + range[1]) / 2).round()} seconds instead of ${total.round()}. Keep every fact and the meaning.',
                      )),
                ),
              if (shared != null) _Warn('${waiting.length} lines need recording. $shared'),
              if (current) Align(alignment: Alignment.centerLeft, child: TextButton.icon(onPressed: () => player.playUrl(s.api!.voiceClipUrl(s.slug!, 'all', ++plays)), icon: const Icon(Icons.play_circle_outline), label: const Text('Play the whole narration'))),
              for (final sc in (script['scenes'] as List).cast<Json>())
                _SceneRow(
                  quiet: shared != null,
                  onHear: node('voice:${sc['id']}')?['status'] == 'fresh' ? () => player.playUrl(s.api!.voiceClipUrl(s.slug!, '${sc['id']}', ++plays)) : null,
                  onEdit: () {
                    s.showScene('${sc['id']}');
                    go(StepId.script);
                  },
                  sc: sc,
                  cast: ((script['cast'] as List?) ?? const []).cast<Json>(),
                  node: node('voice:${sc['id']}'),
                  seconds: ((timing?['scenes'] as List?)?.cast<Json>().cast<Json?>().firstWhere((x) => x!['id'] == sc['id'], orElse: () => null)?['duration'] as num?)?.toDouble(),
                ),
              const SizedBox(height: 12),
              Row(children: [
                Expanded(child: FilledButton.icon(onPressed: s.busy ? null : () => runStage(context, 'voice'), icon: const Icon(Icons.record_voice_over), label: Text(s.busy ? 'Working…' : waiting.isEmpty ? 'Everything is recorded' : 'Record ${waiting.length} line${waiting.length == 1 ? '' : 's'}'))),
                if (s.proMode) ...[const SizedBox(width: 8), Text('Voice: ${tts == 'kokoro' ? 'free natural voice' : tts}', style: t.textTheme.bodySmall)],
              ]),
            ]),
          ),
        ],
        const SizedBox(height: 8),
        StepChecklist(step: StepId.voice, go: go),
      ])),
    ]);
  }
}

class _Warn extends StatelessWidget {
  const _Warn(this.text, {this.action, this.onTap});
  final String text;
  final String? action;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: Palette.warn.withValues(alpha: .12), borderRadius: BorderRadius.circular(12)),
        child: Row(children: [
          const Icon(Icons.warning_amber, color: Palette.warn, size: 20),
          const SizedBox(width: 10),
          Expanded(child: Text(text)),
          if (action != null) TextButton(onPressed: onTap, child: Text(action!)),
        ]),
      );
}

class _CastVoicesCard extends StatelessWidget {
  const _CastVoicesCard({
    required this.script, required this.voices, required this.hearingId, required this.busy,
    required this.onHear, required this.onVoice,
  });
  final Json script;
  final List<String> voices;
  final String? hearingId;
  final bool busy;
  final void Function(Json) onHear;
  final void Function(String, String?) onVoice;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cast = ((script['cast'] as List?) ?? const []).cast<Json>();
    final scenes = ((script['scenes'] as List?) ?? const []).cast<Json>();
    return Section(
      title: 'Character voices',
      help: 'Pick a distinct voice for each speaker in this conversation. Only scenes where that speaker talks are re-voiced.',
      trailing: Pill('${cast.length} speaker${cast.length == 1 ? '' : 's'}', color: Palette.seafoam),
      child: Column(children: [
        for (var i = 0; i < cast.length; i++) ...[
          () {
            final c = cast[i];
            final id = '${c['id']}';
            final col = _voicePalette[i % _voicePalette.length];
            final lines = scenes.expand((sc) => ((sc['lines'] as List?) ?? const []).cast<Json>()).where((l) => l['speaker'] == id).length;
            final cur = '${c['kokoroVoice'] ?? ''}';
            final list = cur.isNotEmpty && !voices.contains(cur) ? [cur, ...voices] : voices;
            return Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: col.withValues(alpha: .07),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: col.withValues(alpha: .42)),
              ),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Container(width: 10, height: 10, decoration: BoxDecoration(color: col, shape: BoxShape.circle)),
                  const SizedBox(width: 8),
                  Expanded(child: Text('${c['name'] ?? id}  ($id · $lines line${lines == 1 ? '' : 's'})', style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800))),
                  if (cur.isNotEmpty && voices.isNotEmpty && !voices.contains(cur)) ...[
                    const Pill('not installed', color: Palette.warn, icon: Icons.warning_amber),
                    const SizedBox(width: 6),
                  ],
                  OutlinedButton.icon(
                    onPressed: hearingId == id ? null : () => onHear(c),
                    icon: hearingId == id ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.play_arrow, size: 16),
                    label: const Text('Hear'),
                  ),
                ]),
                const SizedBox(height: 8),
                if (list.isEmpty)
                  Text(
                    'Install the free Kokoro voice (or switch voices in Settings) to pick a custom voice for this character.',
                    style: t.textTheme.bodySmall?.copyWith(color: Palette.warn),
                  )
                else
                  DropdownButtonFormField<String>(
                    initialValue: cur,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Voice for this character', isDense: true),
                    items: [
                      const DropdownMenuItem(value: '', child: Text('Role default', overflow: TextOverflow.ellipsis)),
                      for (final v in list) DropdownMenuItem(value: v, child: Text(kokoroLabel(v), overflow: TextOverflow.ellipsis)),
                    ],
                    onChanged: busy ? null : (v) => onVoice(id, v),
                  ),
              ]),
            );
          }(),
        ],
      ]),
    );
  }
}

class _SceneRow extends StatelessWidget {
  const _SceneRow({this.quiet = false, required this.sc, required this.cast, required this.node, required this.seconds, required this.onHear, required this.onEdit});
  final VoidCallback? onHear;
  final VoidCallback onEdit;
  final bool quiet;
  final Json sc;
  final List<Json> cast;
  final Json? node;
  final double? seconds;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final st = node?['status'];
    final fresh = st == 'fresh';
    final lines = ((sc['lines'] as List?) ?? const []).cast<Json>();
    final speakerIds = lines.map((l) => '${l['speaker']}').toSet().toList();
    String labelFor(String id) {
      if (id == 'narrator') return 'Narrator';
      final m = cast.cast<Json?>().firstWhere((c) => c?['id'] == id, orElse: () => null);
      return '${m?['name'] ?? id}';
    }
    Color colorFor(String id) {
      final idx = cast.indexWhere((c) => c['id'] == id);
      return idx < 0 ? const Color(0xFF94A3B8) : _voicePalette[idx % _voicePalette.length];
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(fresh ? Icons.check_circle : Icons.sync_problem, size: 20, color: fresh ? Palette.ok : Palette.warn),
        const SizedBox(width: 10),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (speakerIds.isNotEmpty) ...[
            Wrap(spacing: 6, runSpacing: 4, children: [
              for (final sp in speakerIds) Pill(labelFor(sp), color: colorFor(sp)),
            ]),
            const SizedBox(height: 4),
          ],
          Text('${sc['narration']}'),
          if (fresh || !quiet) Text(fresh ? '${seconds?.toStringAsFixed(1) ?? '–'}s · up to date' : ((node?['reasons'] as List?)?.join(' ') ?? 'Not recorded yet'), style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
        ])),
        if (onHear != null) IconButton(tooltip: 'Play this line', visualDensity: VisualDensity.compact, icon: const Icon(Icons.play_arrow), onPressed: onHear),
        IconButton(tooltip: 'Edit line', visualDensity: VisualDensity.compact, icon: const Icon(Icons.edit_outlined, size: 18), onPressed: onEdit),
      ]),
    );
  }
}
