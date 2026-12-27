import 'package:flutter/material.dart';
import '../api.dart';
import '../main.dart';
import '../widgets/common.dart';
import '../widgets/plain_checks.dart';
import '../widgets/video_opener.dart';
import 'resources_screen.dart';
import 'settings/ai_writer_tab.dart';
import 'settings/brand_tab.dart';
import 'settings/system_tab.dart';
import 'settings/voice_tab.dart';

enum _SettingsSection { overview, ai, voice, brand, system }

class SettingsScreen extends StatefulWidget {
  const SettingsScreen({super.key, this.initial, this.initialModels});
  final Json? initial;
  final Json? initialModels;
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  _SettingsSection section = _SettingsSection.overview;
  Json? st;
  Json? modelCatalog;
  bool loadingModels = false;
  bool testingLlm = false;
  bool savingAi = false;
  Json? testResult;
  String? error;

  final k = {
    for (final n in [
      'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'OPENAI_API_KEY', 'OPENAI_BASE_URL',
      'OPENAI_MODEL', 'CLAUDE_CLI_MODEL', 'SCRIPT_MODEL', 'GEMINI_MODEL',
      'GEMINI_CLI_MODEL', 'AGY_MODEL', 'OPENCODE_MODEL', 'GROK_MODEL', 'CODEX_MODEL', 'AIDER_MODEL', 'ELEVENLABS_API_KEY', 'LLM_COMMAND',
    ]) n: TextEditingController(),
  };
  final brandOpenAiKey = TextEditingController();
  final brandGeminiKey = TextEditingController();
  final name = TextEditingController(), handle = TextEditingController(), niche = TextEditingController();
  String llm = 'auto', selectedCardId = '', tts = 'silent', image = 'placeholder', piperModel = '', kokoroVoice = 'af_heart';

  @override
  void initState() {
    super.initState();
    if (widget.initialModels != null) modelCatalog = widget.initialModels;
    if (widget.initial != null) {
      _applyInitial(widget.initial!);
    } else {
      _load();
    }
  }

  @override
  void dispose() {
    for (final c in k.values) {
      c.dispose();
    }
    brandOpenAiKey.dispose();
    brandGeminiKey.dispose();
    name.dispose();
    handle.dispose();
    niche.dispose();
    super.dispose();
  }

  void _applyInitial(Json r, {bool keepChoices = false}) {
    final cfg = r['config'] as Json;
    final pv = cfg['providers'] as Json, ch = cfg['channel'] as Json, vo = cfg['voice'] as Json;
    final keys = r['keys'] as Json;
    final resolvedId = '${(r['doctor'] as Json?)?['resolved']?['llm'] ?? 'none'}';
    st = r;
    if (!keepChoices) {
      llm = '${pv['llm']}';
      if (selectedCardId.isEmpty) selectedCardId = resolvedId != 'none' ? resolvedId : 'agy';
      tts = '${pv['tts']}';
      image = '${pv['image']}';
      piperModel = '${vo['piperModel'] ?? ''}';
      kokoroVoice = '${vo['kokoroVoice'] ?? 'af_heart'}';
      name.text = '${ch['name']}';
      handle.text = '${ch['handle']}';
      niche.text = '${ch['niche']}';
    }
    for (final n in ['OPENAI_BASE_URL', 'OPENAI_MODEL', 'CLAUDE_CLI_MODEL', 'SCRIPT_MODEL', 'GEMINI_MODEL', 'GEMINI_CLI_MODEL', 'AGY_MODEL', 'OPENCODE_MODEL', 'GROK_MODEL', 'CODEX_MODEL', 'AIDER_MODEL', 'LLM_COMMAND']) {
      k[n]!.text = '${keys[n] ?? ''}';
    }
  }

  Future<void> _load() async {
    try {
      final r = await Scope.read(context).api!.settings();
      if (!mounted) return;
      _apply(r);
      _refreshModels();
    } on ApiException catch (e) {
      if (mounted) setState(() => error = e.message);
    }
  }

  Future<void> _refreshModels({String? baseUrl}) async {
    if (!mounted) return;
    setState(() => loadingModels = true);
    try {
      final base = baseUrl ?? (k['OPENAI_BASE_URL']!.text.trim().isNotEmpty ? k['OPENAI_BASE_URL']!.text.trim() : null);
      final r = await Scope.read(context).api!.llmModels(baseUrl: base);
      if (mounted) setState(() => modelCatalog = r);
    } on ApiException {
      // ignore transient or older server without /settings/models
    } finally {
      if (mounted) setState(() => loadingModels = false);
    }
  }

  void _apply(Json r, {bool keepChoices = false}) {
    setState(() => _applyInitial(r, keepChoices: keepChoices));
  }

  Future<void> _save(Future<Json> Function(Api) f, String ok, {bool keepChoices = false, bool refreshModels = false}) async {
    try {
      final state = Scope.read(context);
      final r = await f(state.api!);
      _apply(r, keepChoices: keepChoices);
      await state.refreshProjects();
      if (refreshModels) await _refreshModels();
      if (mounted) toast(context, ok);
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    }
  }

  Future<void> _saveAndActivateAi(String targetId, List<String> saveKeys, String chosenLlm) async {
    if (savingAi) return;
    setState(() => savingAi = true);
    try {
      final state = Scope.read(context);
      final keyBody = <String, String>{};
      for (final n in saveKeys) {
        final v = k[n]!.text.trim();
        if (n.endsWith('_KEY') && v.isEmpty) continue;
        keyBody[n] = v;
      }
      if (keyBody.isNotEmpty) {
        await state.api!.saveKeys(keyBody);
        for (final n in saveKeys) {
          if (n.endsWith('_KEY')) k[n]!.clear();
        }
      }
      final r = await state.api!.saveSettings({'providers': {'llm': chosenLlm}});
      setState(() {
        llm = chosenLlm;
        selectedCardId = targetId;
        testResult = null;
      });
      _apply(r, keepChoices: true);
      await state.refreshProjects();
      await _refreshModels();
      if (mounted) toast(context, chosenLlm == 'auto' ? 'AI settings saved (Auto fallback)' : 'Active AI set to $targetId');
    } on ApiException catch (e) {
      if (mounted) toast(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => savingAi = false);
    }
  }

  Future<void> _testAi(String targetId) async {
    if (testingLlm) return;
    setState(() {
      testingLlm = true;
      testResult = null;
    });
    final overrides = <String, String>{};
    final activeEnvKey = AiWriterTab.envKeyFor(targetId);
    for (final entry in k.entries) {
      final v = entry.value.text.trim();
      if (v.isNotEmpty) {
        overrides[entry.key] = v;
      } else if (entry.key == activeEnvKey) {
        overrides[entry.key] = '';
      }
    }
    try {
      final r = await Scope.read(context).api!.testLlm(provider: targetId, overrides: overrides);
      if (mounted) setState(() => testResult = {...r, 'target': targetId});
    } on ApiException catch (e) {
      if (mounted) setState(() => testResult = {'ok': false, 'error': e.message, 'target': targetId});
    } finally {
      if (mounted) setState(() => testingLlm = false);
    }
  }

  Future<void> _openLink(String url) async {
    final opened = await openExternalUrl(url);
    if (!opened && mounted) {
      await copyText(context, url, 'Copied link: $url');
    } else if (mounted) {
      toast(context, 'Opened $url');
    }
  }

  Future<void> _openResources() async {
    await Navigator.push(context, MaterialPageRoute(builder: (_) => const ResourcesScreen()));
    if (mounted) _load();
  }

  static const _navItems = <({_SettingsSection id, String label, String subtitle, IconData icon})>[
    (id: _SettingsSection.overview, label: 'Overview', subtitle: 'Readiness & mode', icon: Icons.dashboard_outlined),
    (id: _SettingsSection.ai, label: 'AI Writer', subtitle: 'Providers & models', icon: Icons.smart_toy_outlined),
    (id: _SettingsSection.voice, label: 'Voice & Pacing', subtitle: 'Narrators & speed', icon: Icons.record_voice_over_outlined),
    (id: _SettingsSection.brand, label: 'Visuals & Brand', subtitle: 'Images & channel', icon: Icons.palette_outlined),
    (id: _SettingsSection.system, label: 'System', subtitle: 'Models, CLI & server', icon: Icons.settings_outlined),
  ];

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: st == null
          ? Center(child: error != null ? Padding(padding: const EdgeInsets.all(24), child: Text(error!)) : const CircularProgressIndicator())
          : LayoutBuilder(builder: (context, box) {
              final wide = box.maxWidth >= 840;
              final pane = ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
                children: [
                  Align(
                    alignment: Alignment.topCenter,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 760),
                      child: _buildSectionBody(context),
                    ),
                  ),
                ],
              );
              if (wide) {
                return Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(
                      width: 248,
                      child: Material(
                        color: Theme.of(context).colorScheme.surfaceContainerLow,
                        child: ListView(
                          padding: const EdgeInsets.all(10),
                          children: [
                            for (final item in _navItems)
                              Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: ListTile(
                                  dense: true,
                                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                                  selected: section == item.id,
                                  leading: Icon(item.icon, size: 20),
                                  title: Text(item.label, style: const TextStyle(fontWeight: FontWeight.w700)),
                                  subtitle: Text(item.subtitle, style: const TextStyle(fontSize: 11)),
                                  onTap: () => setState(() => section = item.id),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ),
                    const VerticalDivider(width: 1),
                    Expanded(child: pane),
                  ],
                );
              }
              return Column(
                children: [
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
                    child: Row(
                      children: [
                        for (final item in _navItems)
                          Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              avatar: Icon(item.icon, size: 16),
                              label: Text(item.label),
                              selected: section == item.id,
                              onSelected: (_) => setState(() => section = item.id),
                            ),
                          ),
                      ],
                    ),
                  ),
                  const Divider(height: 1),
                  Expanded(child: pane),
                ],
              );
            }),
    );
  }

  Widget _buildSectionBody(BuildContext context) => switch (section) {
        _SettingsSection.overview => _overview(Theme.of(context)),
        _SettingsSection.ai => AiWriterTab(
            settings: st!,
            modelCatalog: modelCatalog,
            loadingModels: loadingModels,
            testingLlm: testingLlm,
            savingAi: savingAi,
            testResult: testResult,
            llm: llm,
            selectedCardId: selectedCardId,
            controllers: k,
            onPickCard: (id) => setState(() {
              selectedCardId = id;
              testResult = null;
            }),
            onToggleAuto: (on) => setState(() {
              llm = on ? 'auto' : (selectedCardId.isNotEmpty ? selectedCardId : 'agy');
            }),
            onRefreshModels: () => _refreshModels(),
            onTestAi: _testAi,
            onSaveAndActivate: _saveAndActivateAi,
            onUseLocalSource: (baseUrl, model) async {
              setState(() {
                k['OPENAI_BASE_URL']!.text = baseUrl;
                k['OPENAI_MODEL']!.text = model;
                selectedCardId = 'openai';
                llm = 'openai';
              });
              await _saveAndActivateAi('openai', ['OPENAI_BASE_URL', 'OPENAI_MODEL'], 'openai');
            },
            onRemoveKey: (key) => _save((a) => a.saveKeys({key: ''}), 'Removed', keepChoices: true, refreshModels: true),
            onOpenLink: _openLink,
            onRecheckCli: _load,
          ),
        _SettingsSection.voice => VoiceTab(
            settings: st!,
            tts: tts,
            piperModel: piperModel,
            kokoroVoice: kokoroVoice,
            elevenLabsCtrl: k['ELEVENLABS_API_KEY']!,
            onTtsChanged: (v) => setState(() => tts = v),
            onPiperChanged: (v) => setState(() => piperModel = v),
            onKokoroChanged: (v) => setState(() => kokoroVoice = v),
            onSave: () async {
              if (tts == 'elevenlabs' && k['ELEVENLABS_API_KEY']!.text.trim().isNotEmpty) {
                await Scope.read(context).api!.saveKeys({'ELEVENLABS_API_KEY': k['ELEVENLABS_API_KEY']!.text.trim()});
                k['ELEVENLABS_API_KEY']!.clear();
              }
              await _save(
                (a) => a.saveSettings({
                  'providers': {'tts': tts},
                  'voice': {if (piperModel.isNotEmpty) 'piperModel': piperModel, if (tts == 'kokoro') 'kokoroVoice': kokoroVoice},
                }),
                'Voice saved',
              );
            },
            onRemoveElevenLabsKey: () => _save((a) => a.saveKeys({'ELEVENLABS_API_KEY': ''}), 'Removed', keepChoices: true),
            onOpenResources: _openResources,
            onReload: _load,
            onPaceSaved: _apply,
          ),
        _SettingsSection.brand => BrandTab(
            settings: st!,
            image: image,
            openAiKeyCtrl: brandOpenAiKey,
            geminiKeyCtrl: brandGeminiKey,
            nameCtrl: name,
            handleCtrl: handle,
            nicheCtrl: niche,
            onImageChanged: (v) => setState(() => image = v),
            onSaveImage: () async {
              final saveBody = <String, String>{};
              if ((image == 'openai' || image == 'auto') && brandOpenAiKey.text.trim().isNotEmpty) {
                saveBody['OPENAI_API_KEY'] = brandOpenAiKey.text.trim();
              }
              if ((image == 'gemini' || image == 'auto') && brandGeminiKey.text.trim().isNotEmpty) {
                saveBody['GEMINI_API_KEY'] = brandGeminiKey.text.trim();
              }
              if (saveBody.isNotEmpty) {
                await Scope.read(context).api!.saveKeys(saveBody);
                if (saveBody.containsKey('OPENAI_API_KEY')) brandOpenAiKey.clear();
                if (saveBody.containsKey('GEMINI_API_KEY')) brandGeminiKey.clear();
              }
              await _save((a) => a.saveSettings({'providers': {'image': image}}), 'Image settings saved');
            },
            onRemoveOpenAiKey: () => _save((a) => a.saveKeys({'OPENAI_API_KEY': ''}), 'Removed', keepChoices: true),
            onRemoveGeminiKey: () => _save((a) => a.saveKeys({'GEMINI_API_KEY': ''}), 'Removed', keepChoices: true),
            onSaveChannel: () => _save(
              (a) => a.saveSettings({'channel': {'name': name.text.trim(), 'handle': handle.text.trim(), 'niche': niche.text.trim()}}),
              'Channel saved',
            ),
            onPresenterSaved: _apply,
          ),
        _SettingsSection.system => SystemTab(onOpenResources: _openResources),
      };

  Widget _overview(ThemeData t) {
    final s = Scope.of(context);
    final d = st!['doctor'] as Json;
    final checks = (d['checks'] as List).cast<Json>();
    final resolved = (d['resolved'] as Json?) ?? const {};
    final provs = ((st!['llmProviders'] as List?) ?? const []).cast<Json>();
    final llmId = '${resolved['llm'] ?? 'none'}';
    final llmLabel = provs.cast<Json?>().firstWhere((p) => p?['id'] == llmId, orElse: () => null)?['label'] ?? (llmId == 'none' ? 'Not connected' : llmId);
    final ttsId = '${resolved['tts'] ?? 'silent'}';
    final ttsLabel = switch (ttsId) { 'kokoro' => 'Kokoro', 'piper' => 'Piper', 'elevenlabs' => 'ElevenLabs', 'espeak' => 'eSpeak', _ => 'Silent' };
    final imgId = '${resolved['image'] ?? 'placeholder'}';
    final imgLabel = imgId == 'openai' ? 'OpenAI Images' : 'Placeholders / uploads';
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Section(
        title: 'Interface mode',
        help: 'Errors, warnings and progress are always shown in both.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SegmentedButton<bool>(
            segments: const [ButtonSegment(value: false, label: Text('Simple')), ButtonSegment(value: true, label: Text('Pro'))],
            selected: {s.proMode},
            showSelectedIcon: false,
            onSelectionChanged: (v) => s.setProMode(v.first),
          ),
          const SizedBox(height: 6),
          Text(s.proMode ? 'Every control, including full instructions, logs and scoring.' : 'Just what you need to make a video.'),
        ]),
      ),
      const SizedBox(height: 12),
      Section(
        title: 'Studio readiness',
        help: d['ready'] == true
            ? 'Everything needed for real voiced videos is ready.'
            : 'Complete the items below to start making real videos.',
        trailing: Pill(d['ready'] == true ? 'Ready' : 'Needs setup', color: d['ready'] == true ? Palette.ok : Palette.warn),
        child: Column(children: [
          // Simple shows only what is left to do, in everyday words.
          for (final c in s.proMode ? checks : checks.where((c) => c['ok'] != true && c['required'] == true))
            ListTile(
              dense: true,
              contentPadding: EdgeInsets.zero,
              leading: Icon(
                c['ok'] == true ? Icons.check_circle : (c['required'] == true ? Icons.error_outline : Icons.info_outline),
                color: c['ok'] == true ? Palette.ok : (c['required'] == true ? Palette.warn : t.colorScheme.outline),
              ),
              title: Text(s.proMode ? '${c['label']}' : plainCheck(c).$1),
              subtitle: c['ok'] == true || c['hint'] == null ? null : Text(s.proMode ? '${c['hint']}' : plainCheck(c).$2),
              trailing: c['ok'] == true ? null : _fixButtonFor('${c['label']}'),
            ),
        ]),
      ),
      const SizedBox(height: 12),
      Wrap(spacing: 8, runSpacing: 8, children: [
        ActionChip(
          avatar: const Icon(Icons.smart_toy_outlined, size: 16),
          label: Text('AI: $llmLabel'),
          onPressed: () => setState(() => section = _SettingsSection.ai),
        ),
        ActionChip(
          avatar: const Icon(Icons.record_voice_over_outlined, size: 16),
          label: Text('Voice: $ttsLabel'),
          onPressed: () => setState(() => section = _SettingsSection.voice),
        ),
        ActionChip(
          avatar: const Icon(Icons.palette_outlined, size: 16),
          label: Text('Images: $imgLabel'),
          onPressed: () => setState(() => section = _SettingsSection.brand),
        ),
      ]),
    ]);
  }

  Widget? _fixButtonFor(String label) {
    final l = label.toLowerCase();
    if (l.contains('script') || l.contains('llm') || l.contains('ai')) {
      return TextButton(onPressed: () => setState(() => section = _SettingsSection.ai), child: const Text('Fix AI'));
    }
    if (l.contains('voice') || l.contains('kokoro') || l.contains('piper')) {
      return TextButton(onPressed: () => setState(() => section = _SettingsSection.voice), child: const Text('Fix Voice'));
    }
    if (l.contains('chrome') || l.contains('browser') || l.contains('ffmpeg')) {
      return TextButton(onPressed: _openResources, child: const Text('Resources'));
    }
    return null;
  }
}
