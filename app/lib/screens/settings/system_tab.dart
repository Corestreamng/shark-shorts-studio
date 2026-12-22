import 'package:flutter/material.dart';
import '../../api.dart';
import '../../main.dart';
import '../../theme.dart';
import '../../widgets/about_card.dart';
import '../../widgets/cli_path_card.dart';
import '../../widgets/common.dart';

/// System & Advanced tab: resources/models, CLI PATH, LAN phone access, server connection and About.
class SystemTab extends StatelessWidget {
  const SystemTab({super.key, required this.onOpenResources});
  final VoidCallback onOpenResources;

  @override
  Widget build(BuildContext context) {
    final s = Scope.of(context);
    final t = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Section(
        title: 'Resources & models',
        help: 'Install or remove voice models, extra languages, Piper voices, the renderer browser, or move your data folder.',
        child: FilledButton.tonalIcon(
          onPressed: onOpenResources,
          icon: const Icon(Icons.storage_outlined),
          label: const Text('Manage resources & models'),
        ),
      ),
      const SizedBox(height: 12),
      CliPathCard(load: s.api!.cliStatus, add: s.api!.cliInstall, remove: s.api!.cliRemove),
      const SizedBox(height: 12),
      Section(
        title: 'Connection',
        help: s.hasLocalEngine ? 'Built-in studio engine (${s.api!.base})' : s.api!.base,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (s.health?['lan'] is Map) ...[
            _lanInfo(context, t, s.health!['lan'] as Json, s.api!.token, '${s.health?['workspace'] ?? ''}'),
            const SizedBox(height: 12),
          ],
          OutlinedButton.icon(
            onPressed: () async {
              await s.disconnect();
              if (context.mounted) Navigator.of(context).popUntil((r) => r.isFirst);
            },
            icon: const Icon(Icons.link_off),
            label: Text(s.hasLocalEngine ? 'Switch to another server' : 'Disconnect'),
          ),
        ]),
      ),
      const SizedBox(height: 12),
      const AboutCard(),
    ]);
  }

  Widget _lanInfo(BuildContext context, ThemeData t, Json lan, String token, String workspace) {
    final tk = AbyssalTokens.of(context);
    final urls = ((lan['urls'] as List?) ?? const []).cast<String>();
    final hasWeb = lan['web'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 6, children: [
        Pill('Desktop studio: active', color: tk.ok, icon: Icons.computer),
        Pill(urls.isNotEmpty ? 'Phone server: LAN ready' : 'Phone server: port ${lan['port']}', color: tk.seafoam, icon: Icons.phonelink),
        Pill('CLI: shark-shorts-studio-cli', color: tk.fin, icon: Icons.terminal),
      ]),
      const SizedBox(height: 12),
      Container(
        width: double.infinity,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: tk.isDark ? const Color(0xFF050C14) : tk.reef,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: tk.border),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Connect from your phone (same Wi-Fi):', style: t.textTheme.labelLarge?.copyWith(color: tk.seafoam)),
          const SizedBox(height: 6),
          if (urls.isEmpty)
            Text('No Wi-Fi/LAN address detected. Local address: http://127.0.0.1:${lan['port']}', style: t.textTheme.bodySmall)
          else
            for (final u in urls)
              Row(children: [
                Expanded(child: SelectableText(hasWeb ? '$u/?token=$token' : u, style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
                IconButton(tooltip: 'Copy address', icon: const Icon(Icons.copy, size: 18), onPressed: () => copyText(context, u, 'Copied server address')),
              ]),
          Row(children: [
            Expanded(child: SelectableText('Token: $token', style: const TextStyle(fontFamily: 'monospace', fontSize: 12))),
            IconButton(tooltip: 'Copy token', icon: const Icon(Icons.key, size: 18), onPressed: () => copyText(context, token, 'Copied token')),
          ]),
          if (workspace.isNotEmpty)
            SelectableText('Workspace: $workspace', style: t.textTheme.bodySmall?.copyWith(fontFamily: 'monospace')),
        ]),
      ),
    ]);
  }
}
