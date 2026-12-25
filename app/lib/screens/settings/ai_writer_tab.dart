import 'package:flutter/material.dart';
import '../../api.dart';
import '../../theme.dart';
import '../../widgets/common.dart';

/// Single, calm 3-step AI Writer selector:
/// 1) Active summary banner + Automatic / Locked toggle
/// 2) Grouped provider cards (Installed CLIs, Cloud API keys, Local & custom)
/// 3) One contextual setup panel with model selector, "Test AI", and unified "Save & Activate".
class AiWriterTab extends StatelessWidget {
  const AiWriterTab({
    super.key,
    required this.settings,
    required this.modelCatalog,
    required this.loadingModels,
    required this.testingLlm,
    this.savingAi = false,
    required this.testResult,
    required this.llm,
    required this.selectedCardId,
    required this.controllers,
    required this.onPickCard,
    required this.onToggleAuto,
    required this.onRefreshModels,
    required this.onTestAi,
    required this.onSaveAndActivate,
    required this.onUseLocalSource,
    required this.onRemoveKey,
    required this.onOpenLink,
    required this.onRecheckCli,
  });

  final Json settings;
  final Json? modelCatalog;
  final bool loadingModels;
  final bool testingLlm;
  final bool savingAi;
  final Json? testResult;
  final String llm;
  final String selectedCardId;
  final Map<String, TextEditingController> controllers;
  final ValueChanged<String> onPickCard;
  final ValueChanged<bool> onToggleAuto;
  final VoidCallback onRefreshModels;
  final ValueChanged<String> onTestAi;
  final Future<void> Function(String targetId, List<String> saveKeys, String chosenLlm) onSaveAndActivate;
  final Future<void> Function(String baseUrl, String model) onUseLocalSource;
  final Future<void> Function(String key) onRemoveKey;
  final Future<void> Function(String url) onOpenLink;
  final VoidCallback onRecheckCli;

  static const _groups = <({String title, List<String> ids})>[
    (title: 'Sign in with CLI (no API key needed)', ids: ['agy', 'claude-cli', 'gemini-cli', 'opencode', 'grok', 'codex', 'aider']),
    (title: 'Cloud API keys', ids: ['gemini', 'anthropic', 'openai']),
    (title: 'Local / Custom', ids: ['command']),
  ];

  static String? envKeyFor(String id) => switch (id) {
        'claude-cli' => 'CLAUDE_CLI_MODEL',
        'anthropic' => 'SCRIPT_MODEL',
        'gemini' => 'GEMINI_MODEL',
        'gemini-cli' => 'GEMINI_CLI_MODEL',
        'agy' => 'AGY_MODEL',
        'opencode' => 'OPENCODE_MODEL',
        'grok' => 'GROK_MODEL',
        'codex' => 'CODEX_MODEL',
        'aider' => 'AIDER_MODEL',
        'openai' => 'OPENAI_MODEL',
        _ => null,
      };

  static ({String tag, IconData icon}) _metaFor(String id) => switch (id) {
        'agy' => (tag: 'Free · CLI', icon: Icons.terminal),
        'claude-cli' => (tag: 'Subscription · CLI', icon: Icons.terminal),
        'gemini-cli' => (tag: 'Free tier · CLI', icon: Icons.terminal),
        'opencode' => (tag: 'Open-source · CLI', icon: Icons.terminal),
        'grok' => (tag: 'Grok / Cursor · CLI', icon: Icons.terminal),
        'codex' => (tag: 'OpenAI · CLI', icon: Icons.terminal),
        'aider' => (tag: 'BYO key · CLI', icon: Icons.terminal),
        'gemini' => (tag: 'API key · Free tier', icon: Icons.auto_awesome),
        'anthropic' => (tag: 'API key · Paid', icon: Icons.smart_toy_outlined),
        'openai' => (tag: 'API key or Local', icon: Icons.hub_outlined),
        'command' => (tag: 'Custom shell', icon: Icons.code),
        _ => (tag: 'AI provider', icon: Icons.smart_toy_outlined),
      };

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final tk = AbyssalTokens.of(context);
    final provs = (settings['llmProviders'] as List).cast<Json>();
    final keys = settings['keys'] as Json;
    final resolved = (settings['doctor'] as Json?)?['resolved'] as Json?;
    final resolvedId = '${resolved?['llm'] ?? 'none'}';
    final isAuto = llm == 'auto';
    final chainIds = llm.split(',').map((s) => s.trim()).where((s) => s.isNotEmpty).toList();
    final isChain = !isAuto && chainIds.length > 1;
    final activeId = isAuto || isChain ? resolvedId : llm;
    final activeInfo = provs.cast<Json?>().firstWhere((p) => p!['id'] == activeId, orElse: () => null);
    final catProviders = (modelCatalog?['providers'] as Json?) ?? {};
    final catActive = modelCatalog?['active'] as Json?;
    final localSources = ((modelCatalog?['localSources'] as List?) ?? const []).cast<Json>();

    final activeLabel = '${catActive?['label'] ?? activeInfo?['label'] ?? (resolvedId == 'none' ? 'No AI connected' : resolvedId)}';
    final activeModel = '${catActive?['model'] ?? activeInfo?['model'] ?? resolved?['llmModel'] ?? ''}';

    final byId = {for (final p in provs) '${p['id']}': p};
    final focusId = byId.containsKey(selectedCardId)
        ? selectedCardId
        : (byId.containsKey(activeId) ? activeId : (provs.isNotEmpty ? '${provs.first['id']}' : 'agy'));
    final focusInfo = byId[focusId];

    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      // Active AI banner
      Container(
        width: double.infinity,
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: (resolvedId == 'none' ? Palette.bad : tk.ok).withValues(alpha: .45)),
        ),
        child: Wrap(
          spacing: 10,
          runSpacing: 8,
          alignment: WrapAlignment.spaceBetween,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(resolvedId == 'none' ? Icons.warning_amber_rounded : Icons.check_circle, size: 18, color: resolvedId == 'none' ? Palette.bad : tk.ok),
                const SizedBox(width: 6),
                Text(
                  resolvedId == 'none' ? 'No AI connected yet' : 'Active: $activeLabel',
                  style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800),
                ),
              ]),
              const SizedBox(height: 2),
              Text(
                resolvedId == 'none'
                    ? 'Pick a provider below to start writing real scripts.'
                    : [
                        if (activeModel.isNotEmpty) 'Model: $activeModel',
                        if (isAuto)
                          'Automatic fallback enabled'
                        else if (isChain)
                          'Fallback chain: ${chainIds.join(' → ')}'
                        else
                          'Locked to this provider',
                      ].join(' · '),
                style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
              ),
            ]),
            Row(mainAxisSize: MainAxisSize.min, children: [
              Text('Auto fallback', style: t.textTheme.labelMedium),
              const SizedBox(width: 6),
              Switch(value: isAuto, onChanged: onToggleAuto),
            ]),
          ],
        ),
      ),
      const SizedBox(height: 16),

      // Step 1: Clean grouped provider cards — Ready first, uninstalled CLIs neatly tucked away
      Row(children: [
        Expanded(child: Text('1. Choose your AI', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800))),
        IconButton(
          tooltip: 'Refresh available & local models',
          onPressed: loadingModels ? null : onRefreshModels,
          icon: loadingModels
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.refresh),
        ),
      ]),
      const SizedBox(height: 6),
      ...() {
        final readyIds = provs.where((p) => p['available'] == true).map((p) => '${p['id']}').toList();
        final readySet = readyIds.toSet();
        final cliUninstalled = _groups[0].ids.where((id) => byId.containsKey(id) && !readySet.contains(id)).toList();
        final cloudUninstalled = _groups[1].ids.where((id) => byId.containsKey(id) && !readySet.contains(id)).toList();
        final customUninstalled = _groups[2].ids.where((id) => byId.containsKey(id) && !readySet.contains(id)).toList();

        Widget gridFor(List<String> ids) => LayoutBuilder(builder: (c, box) {
              final cols = box.maxWidth > 540 ? 2 : 1;
              const gap = 8.0;
              final w = (box.maxWidth - (cols - 1) * gap) / cols;
              return Wrap(
                spacing: gap,
                runSpacing: gap,
                children: [
                  for (final id in ids)
                    if (byId[id] case final p?)
                      SizedBox(
                        width: w,
                        child: _ProviderCard(
                          info: p,
                          meta: _metaFor(id),
                          selected: focusId == id,
                          active: activeId == id && resolvedId != 'none',
                          onTap: () => onPickCard(id),
                        ),
                      ),
                ],
              );
            });

        return <Widget>[
          if (readyIds.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.only(top: 4, bottom: 6),
              child: Text('Ready on this computer', style: t.textTheme.labelLarge?.copyWith(color: tk.ok, fontWeight: FontWeight.w700)),
            ),
            gridFor(readyIds),
          ],
          if (cloudUninstalled.isNotEmpty) ...[
            Padding(
              padding: const EdgeInsets.only(top: 12, bottom: 6),
              child: Text('Add a cloud API key', style: t.textTheme.labelLarge?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            ),
            gridFor(cloudUninstalled),
          ],
          if (cliUninstalled.isNotEmpty || customUninstalled.isNotEmpty) ...[
            const SizedBox(height: 6),
            Theme(
              data: t.copyWith(dividerColor: Colors.transparent),
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                initiallyExpanded: readyIds.isEmpty || cliUninstalled.contains(focusId) || customUninstalled.contains(focusId),
                title: Text(
                  'More CLI & custom connectors (${cliUninstalled.length + customUninstalled.length})',
                  style: t.textTheme.labelLarge?.copyWith(color: t.colorScheme.onSurfaceVariant),
                ),
                subtitle: Text(
                  [
                    for (final id in [...cliUninstalled, ...customUninstalled]) '${byId[id]?['label'] ?? id}',
                  ].join(', '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                children: [
                  gridFor([...cliUninstalled, ...customUninstalled]),
                  const SizedBox(height: 6),
                ],
              ),
            ),
          ],
        ];
      }(),

      if (localSources.isNotEmpty) ...[
        const SizedBox(height: 12),
        _localSourcesPanel(t, tk, localSources),
      ],

      const SizedBox(height: 18),

      // Step 2: Single contextual configuration panel
      Text('2. Configure & test', style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
      const SizedBox(height: 8),
      if (focusInfo != null)
        _setupPanel(
          context: context,
          t: t,
          tk: tk,
          targetId: focusId,
          selInfo: focusInfo,
          keys: keys,
          catProviders: catProviders,
          localSources: localSources,
          isAuto: isAuto,
        ),

      const SizedBox(height: 12),
      Theme(
        data: t.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          tilePadding: EdgeInsets.zero,
          title: const Text('How Automatic fallback works'),
          subtitle: const Text('When Auto fallback is ON, the studio tries connected providers in order.'),
          children: [
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Text(
                'Order: Claude Code CLI → Anthropic API → Gemini API → OpenAI / Local server → Gemini CLI → Antigravity CLI (agy) → OpenCode → Grok Build / Cursor → Codex → Aider → Custom command. '
                'Turn Auto fallback OFF to always lock script writing to your chosen provider.',
                style: t.textTheme.bodySmall?.copyWith(color: t.colorScheme.onSurfaceVariant),
              ),
            ),
          ],
        ),
      ),
    ]);
  }

  Widget _setupPanel({
    required BuildContext context,
    required ThemeData t,
    required AbyssalTokens tk,
    required String targetId,
    required Json selInfo,
    required Json keys,
    required Json catProviders,
    required List<Json> localSources,
    required bool isAuto,
  }) {
    final available = selInfo['available'] == true;
    final label = '${selInfo['label'] ?? targetId}';
    final detectedBin = '${selInfo['detectedBin'] ?? ''}';
    final envKey = envKeyFor(targetId);
    final cat = catProviders[targetId] as Json?;
    final models = ((cat?['models'] as List?) ?? const []).cast<Json>();
    final rawCtrl = envKey != null ? controllers[envKey]!.text.trim() : '';
    final current = rawCtrl.isNotEmpty ? rawCtrl : '${cat?['current'] ?? selInfo['model'] ?? ''}';

    final saveKeys = <String>[
      if (targetId == 'gemini') ...['GEMINI_API_KEY', 'GEMINI_MODEL'],
      if (targetId == 'anthropic') ...['ANTHROPIC_API_KEY', 'SCRIPT_MODEL'],
      if (targetId == 'claude-cli') 'CLAUDE_CLI_MODEL',
      if (targetId == 'gemini-cli') 'GEMINI_CLI_MODEL',
      if (targetId == 'agy') 'AGY_MODEL',
      if (targetId == 'opencode') 'OPENCODE_MODEL',
      if (targetId == 'grok') 'GROK_MODEL',
      if (targetId == 'codex') 'CODEX_MODEL',
      if (targetId == 'aider') 'AIDER_MODEL',
      if (targetId == 'openai') ...['OPENAI_API_KEY', 'OPENAI_BASE_URL', 'OPENAI_MODEL'],
      if (targetId == 'command') 'LLM_COMMAND',
    ];

    final chosenLlm = isAuto ? 'auto' : targetId;

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tk.reef.withValues(alpha: .55),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: available ? tk.seafoam.withValues(alpha: .45) : Palette.warn.withValues(alpha: .55)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(label, style: t.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w800))),
          Pill(available ? 'Connected' : 'Needs setup', color: available ? Palette.ok : Palette.warn, icon: available ? Icons.check : Icons.key),
        ]),
        const SizedBox(height: 10),
        if (targetId == 'gemini') ...[
          _secret(context, 'Gemini API key', 'GEMINI_API_KEY', keys),
          OutlinedButton.icon(
            onPressed: () => onOpenLink('https://aistudio.google.com/apikey'),
            icon: const Icon(Icons.open_in_new, size: 16),
            label: const Text('Get Gemini API key'),
          ),
          const SizedBox(height: 10),
        ] else if (targetId == 'anthropic') ...[
          _secret(context, 'Anthropic API key', 'ANTHROPIC_API_KEY', keys),
          OutlinedButton.icon(
            onPressed: () => onOpenLink('https://console.anthropic.com/settings/keys'),
            icon: const Icon(Icons.open_in_new, size: 16),
            label: const Text('Get Anthropic API key'),
          ),
          const SizedBox(height: 10),
        ] else if (targetId == 'claude-cli') ...[
          _cliCard(context, t, tk, available, 'Claude Code CLI', 'npm install -g @anthropic-ai/claude-code', 'claude login', 'https://claude.ai', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'gemini-cli') ...[
          _cliCard(context, t, tk, available, 'Gemini CLI', 'npm install -g @google/gemini-cli', 'gemini', 'https://github.com/google-gemini/gemini-cli', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'agy') ...[
          _cliCard(context, t, tk, available, 'Antigravity CLI (agy)', 'agy install', 'agy', 'https://antigravity.google', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'opencode') ...[
          _cliCard(context, t, tk, available, 'OpenCode CLI', 'curl -fsSL https://opencode.ai/install | bash', 'opencode auth login', 'https://opencode.ai', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'grok') ...[
          _cliCard(
            context,
            t,
            tk,
            available,
            detectedBin.toLowerCase().contains('cursor') ? 'Cursor CLI' : 'Grok Build / Cursor CLI',
            'curl https://cursor.com/install -fsS | bash',
            detectedBin.toLowerCase().contains('cursor') ? 'cursor-agent login' : 'cursor-agent login  # or: grok login',
            'https://cursor.com/docs/cli/overview',
            detectedBin: detectedBin,
            altInstallCmd: 'npm install -g @xai/grok-cli',
            altInstallLabel: 'Or Grok Build CLI:',
          ),
          const SizedBox(height: 10),
        ] else if (targetId == 'codex') ...[
          _cliCard(context, t, tk, available, 'Codex CLI', 'npm install -g @openai/codex', 'codex login', 'https://github.com/openai/codex', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'aider') ...[
          _cliCard(context, t, tk, available, 'Aider CLI', 'pip install aider-chat', 'aider --model openrouter/auto', 'https://aider.chat', detectedBin: detectedBin),
          const SizedBox(height: 10),
        ] else if (targetId == 'openai') ...[
          TextField(controller: controllers['OPENAI_BASE_URL'], decoration: const InputDecoration(labelText: 'Server URL (blank for OpenAI cloud)', hintText: 'http://127.0.0.1:11434/v1')),
          const SizedBox(height: 10),
          _secret(context, 'API key (optional for local Ollama / LM Studio)', 'OPENAI_API_KEY', keys),
        ] else if (targetId == 'command') ...[
          TextField(controller: controllers['LLM_COMMAND'], decoration: const InputDecoration(labelText: 'Custom command', hintText: 'ollama run llama3', helperText: 'Prompt goes to stdin, reply comes from stdout.')),
          const SizedBox(height: 10),
        ],

        if (envKey != null) ...[
          _ModelSelector(
            key: ValueKey('model-sel-$targetId-$envKey'),
            label: 'Model',
            controller: controllers[envKey]!,
            current: current,
            models: models,
            loading: loadingModels,
            onRefresh: onRefreshModels,
          ),
          if ('${cat?['error'] ?? ''}'.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text('Could not fetch live models: ${cat!['error']}', style: t.textTheme.bodySmall?.copyWith(color: Palette.warn)),
          ],
          const SizedBox(height: 12),
        ],

        if (testResult != null && testResult!['target'] == targetId) ...[
          Container(
            width: double.infinity,
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(
              color: (testResult!['ok'] == true ? Palette.ok : Palette.bad).withValues(alpha: .12),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: (testResult!['ok'] == true ? Palette.ok : Palette.bad).withValues(alpha: .4)),
            ),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(testResult!['ok'] == true ? Icons.check_circle : Icons.error_outline, size: 18, color: testResult!['ok'] == true ? Palette.ok : Palette.bad),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  testResult!['ok'] == true
                      ? 'Working! Reply "${testResult!['reply']}" in ${testResult!['latencyMs']} ms.'
                      : 'Test failed: ${testResult!['error']}',
                  style: t.textTheme.bodySmall,
                ),
              ),
            ]),
          ),
        ],

        Wrap(spacing: 8, runSpacing: 8, children: [
          FilledButton.icon(
            onPressed: savingAi ? null : () => onSaveAndActivate(targetId, saveKeys, chosenLlm),
            icon: savingAi
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.check, size: 18),
            label: Text(savingAi ? 'Saving…' : (isAuto ? 'Save settings' : 'Save & Activate')),
          ),
          OutlinedButton.icon(
            onPressed: testingLlm ? null : () => onTestAi(targetId),
            icon: testingLlm
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.bolt, size: 18),
            label: Text(testingLlm ? 'Testing…' : 'Test AI'),
          ),
        ]),
      ]),
    );
  }

  Widget _secret(BuildContext context, String label, String key, Json keys) {
    final set = keys[key] == true;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: TextField(
        controller: controllers[key],
        obscureText: true,
        decoration: InputDecoration(
          labelText: label,
          helperText: set ? 'Saved ✓ — leave blank to keep' : null,
          suffixIcon: set
              ? IconButton(tooltip: 'Remove saved key', icon: const Icon(Icons.delete_outline), onPressed: () => onRemoveKey(key))
              : null,
        ),
      ),
    );
  }

  Widget _cliCard(
    BuildContext context,
    ThemeData t,
    AbyssalTokens tk,
    bool available,
    String cliName,
    String installCmd,
    String loginCmd,
    String portalUrl, {
    String detectedBin = '',
    String? altInstallCmd,
    String? altInstallLabel,
  }) {
    final binNote = detectedBin.isNotEmpty ? ' ($detectedBin)' : '';
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(10),
      decoration: BoxDecoration(
        color: tk.isDark ? const Color(0xFF050C14) : tk.trench,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: tk.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(
          available
              ? '$cliName$binNote is installed. If scripts say not signed in, run:'
              : '$cliName is not detected on this computer. Install and sign in:',
          style: t.textTheme.bodySmall,
        ),
        const SizedBox(height: 6),
        if (!available) ...[
          Row(children: [
            Expanded(child: SelectableText(installCmd, style: TextStyle(fontFamily: 'monospace', fontSize: 12, color: tk.seafoam))),
            IconButton(tooltip: 'Copy install command', icon: const Icon(Icons.copy, size: 16), onPressed: () => copyText(context, installCmd, 'Copied install command')),
          ]),
          if (altInstallCmd != null) ...[
            if (altInstallLabel != null) Text(altInstallLabel, style: t.textTheme.labelSmall?.copyWith(color: t.colorScheme.onSurfaceVariant)),
            Row(children: [
              Expanded(child: SelectableText(altInstallCmd, style: TextStyle(fontFamily: 'monospace', fontSize: 12, color: tk.seafoam))),
              IconButton(tooltip: 'Copy install command', icon: const Icon(Icons.copy, size: 16), onPressed: () => copyText(context, altInstallCmd, 'Copied install command')),
            ]),
          ],
        ],
        Row(children: [
          Expanded(child: SelectableText(loginCmd, style: TextStyle(fontFamily: 'monospace', fontSize: 12, color: tk.seafoam))),
          IconButton(tooltip: 'Copy login command', icon: const Icon(Icons.copy, size: 16), onPressed: () => copyText(context, loginCmd, 'Copied login command')),
        ]),
        Wrap(spacing: 8, runSpacing: 6, children: [
          OutlinedButton.icon(onPressed: () => onOpenLink(portalUrl), icon: const Icon(Icons.open_in_new, size: 16), label: const Text('Setup guide')),
          TextButton.icon(onPressed: onRecheckCli, icon: const Icon(Icons.refresh, size: 16), label: const Text('Re-check')),
        ]),
      ]),
    );
  }

  Widget _localSourcesPanel(ThemeData t, AbyssalTokens tk, List<Json> localSources) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: tk.isDark ? const Color(0xFF050C14) : tk.trench,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: tk.border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Detected local AI servers', style: t.textTheme.labelLarge?.copyWith(color: tk.seafoam)),
        const SizedBox(height: 6),
        for (final src in localSources) ...[
          Text('${src['label']} · ${src['baseUrl']}', style: t.textTheme.bodySmall?.copyWith(fontWeight: FontWeight.w700)),
          const SizedBox(height: 4),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final m in ((src['models'] as List?) ?? const []).cast<Json>())
              ActionChip(
                avatar: const Icon(Icons.memory, size: 15),
                label: Text('${m['id']}'),
                onPressed: () => onUseLocalSource('${src['baseUrl']}', '${m['id']}'),
              ),
          ]),
          const SizedBox(height: 4),
        ],
      ]),
    );
  }
}

class _ModelSelector extends StatefulWidget {
  const _ModelSelector({
    super.key,
    required this.label,
    required this.controller,
    required this.current,
    required this.models,
    required this.loading,
    required this.onRefresh,
  });

  final String label;
  final TextEditingController controller;
  final String current;
  final List<Json> models;
  final bool loading;
  final VoidCallback onRefresh;

  @override
  State<_ModelSelector> createState() => _ModelSelectorState();
}

class _ModelSelectorState extends State<_ModelSelector> {
  static const _customValue = '__custom__';
  bool _manual = false;

  @override
  Widget build(BuildContext context) {
    final labels = <String, String>{};
    for (final m in widget.models) {
      final id = '${m['id']}';
      final lbl = '${m['label'] ?? ''}'.trim();
      labels[id] = (lbl.isNotEmpty && lbl != id) ? '$lbl ($id)' : id;
    }
    final activeText = widget.controller.text.trim().isNotEmpty ? widget.controller.text.trim() : widget.current;
    if (activeText.isNotEmpty && !labels.containsKey(activeText)) labels[activeText] = activeText;

    final useManual = _manual || labels.isEmpty;
    if (useManual) {
      return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: TextField(
            controller: widget.controller,
            decoration: InputDecoration(
              labelText: widget.label,
              hintText: 'Leave blank for CLI default, or enter model ID',
            ),
          ),
        ),
        if (labels.isNotEmpty)
          IconButton(
            tooltip: 'Pick from discovered models',
            icon: const Icon(Icons.list),
            onPressed: () => setState(() => _manual = false),
          ),
        IconButton(
          tooltip: 'Refresh models',
          icon: widget.loading
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.refresh),
          onPressed: widget.loading ? null : widget.onRefresh,
        ),
      ]);
    }

    final initial = labels.containsKey(activeText) ? activeText : labels.keys.first;
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(
        child: DropdownButtonFormField<String>(
          key: ValueKey('ai-model-$initial-${labels.length}'),
          initialValue: initial,
          isExpanded: true,
          decoration: InputDecoration(labelText: widget.label),
          items: [
            for (final e in labels.entries)
              DropdownMenuItem<String>(
                value: e.key,
                child: Text(e.value, overflow: TextOverflow.ellipsis),
              ),
            const DropdownMenuItem<String>(
              value: _customValue,
              child: Text('Custom model ID…'),
            ),
          ],
          onChanged: (v) {
            if (v == null) return;
            if (v == _customValue) {
              setState(() => _manual = true);
              return;
            }
            setState(() {
              widget.controller.text = v == 'default' ? '' : v;
            });
          },
        ),
      ),
      IconButton(
        tooltip: 'Enter custom model ID',
        icon: const Icon(Icons.edit_outlined),
        onPressed: () => setState(() => _manual = true),
      ),
      IconButton(
        tooltip: 'Refresh models',
        icon: widget.loading
            ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
            : const Icon(Icons.refresh),
        onPressed: widget.loading ? null : widget.onRefresh,
      ),
    ]);
  }
}

class _ProviderCard extends StatelessWidget {
  const _ProviderCard({required this.info, required this.meta, required this.selected, required this.active, required this.onTap});
  final Json info;
  final ({String tag, IconData icon}) meta;
  final bool selected;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final cs = t.colorScheme;
    final tk = AbyssalTokens.of(context);
    final available = info['available'] == true;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 140),
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: selected ? cs.primaryContainer.withValues(alpha: .35) : cs.surface,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: selected ? tk.seafoam : cs.outlineVariant, width: selected ? 2 : 1),
        ),
        child: Row(children: [
          Icon(meta.icon, size: 22, color: selected ? tk.seafoam : cs.onSurfaceVariant),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Flexible(child: Text('${info['label']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13))),
                if (active) ...[
                  const SizedBox(width: 6),
                  const Icon(Icons.check_circle, size: 15, color: Palette.ok),
                ],
              ]),
              Text(meta.tag, style: t.textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant, fontSize: 11)),
            ]),
          ),
          Container(
            width: 8,
            height: 8,
            decoration: BoxDecoration(shape: BoxShape.circle, color: available ? Palette.ok : cs.outlineVariant),
          ),
        ]),
      ),
    );
  }
}
