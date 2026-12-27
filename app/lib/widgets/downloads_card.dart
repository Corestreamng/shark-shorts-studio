import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import '../api.dart';
import '../main.dart';
import '../screens/steps/video_step.dart' show ClipPlayer;
import 'common.dart';
import 'sample_player.dart';
import 'save_file.dart';

/// Everything the studio has made for this video. Each one can be watched, heard or read here, and saved.
class DownloadsCard extends StatefulWidget {
  const DownloadsCard({super.key});
  @override
  State<DownloadsCard> createState() => _DownloadsCardState();
}

class _DownloadsCardState extends State<DownloadsCard> {
  final _player = SampleAudioPlayer();
  List<Json>? _files;
  String? _bundle, _error, _key, _saving;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final s = Scope.of(context);
    // Look again whenever a job has made something new.
    final key = '${s.slug} ${s.mediaVersion}';
    if (key != _key && s.slug != null) {
      _key = key;
      _load();
    }
  }

  Future<void> _load() async {
    final s = Scope.read(context);
    try {
      final r = await s.api!.downloads(s.slug!);
      if (mounted) setState(() { _files = (r['files'] as List).cast<Json>(); _bundle = '${r['bundle']}'; _error = null; });
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    }
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  Future<void> _save(String key, String name) async {
    final s = Scope.read(context);
    setState(() => _saving = key);
    await saveDownload(context, s.api!.downloadUrl(s.slug!, key), name);
    if (mounted) setState(() => _saving = null);
  }

  Future<void> _open(Json f) async {
    final s = Scope.read(context);
    final url = s.api!.downloadUrl(s.slug!, '${f['key']}');
    switch (f['group']) {
      case 'video':
        await showDialog<void>(context: context, builder: (_) => MediaDialog(title: '${f['label']}', child: ClipPlayer(url: url, autoPlay: true)));
      case 'sound':
        try {
          await _player.playUrl(url);
          if (mounted) toast(context, 'Playing ${'${f['label']}'.toLowerCase()}');
        } catch (e) {
          if (mounted) toast(context, 'Could not play it: $e', error: true);
        }
      case 'pictures':
        await showDialog<void>(context: context, builder: (_) => MediaDialog(title: '${f['label']}', child: InteractiveViewer(child: Image.network(url))));
      default:
        try {
          final r = await http.get(Uri.parse(url));
          if (r.statusCode >= 400 || !mounted) return;
          await showDialog<void>(context: context, builder: (_) => MediaDialog(title: '${f['label']}', child: SingleChildScrollView(child: SelectableText(r.body))));
        } catch (e) {
          if (mounted) toast(context, 'Could not open it: $e', error: true);
        }
    }
  }

  static const _icons = {'video': Icons.movie_outlined, 'sound': Icons.graphic_eq, 'words': Icons.article_outlined, 'pictures': Icons.image_outlined};
  static const _actions = {'video': ('Play', Icons.play_arrow), 'sound': ('Play', Icons.play_arrow), 'words': ('Read', Icons.visibility_outlined), 'pictures': ('View', Icons.visibility_outlined)};

  static String _size(num b) => b >= 1 << 20 ? '${(b / (1 << 20)).toStringAsFixed(1)} MB' : '${(b / 1024).ceil()} KB';

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final files = _files;
    return Section(
      title: 'Your files',
      help: 'Play or read anything here, or save it to this device.',
      child: _error != null
          ? Row(children: [Expanded(child: Text(_error!)), TextButton(onPressed: _load, child: const Text('Try again'))])
          : files == null
              ? const LinearProgressIndicator()
              : files.isEmpty
                  ? const Text('Nothing to download yet. Your files appear here as they are made.')
                  : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      for (final f in files)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          leading: Icon(_icons[f['group']], color: Palette.seafoam),
                          title: Text('${f['label']}', style: t.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700)),
                          subtitle: Text(_size(f['size'] as num)),
                          trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                            IconButton(tooltip: '${_actions[f['group']]!.$1} ${f['label']}', icon: Icon(_actions[f['group']]!.$2), onPressed: () => _open(f)),
                            IconButton(
                              tooltip: 'Download ${f['label']}',
                              icon: _saving == f['key'] ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download_outlined),
                              onPressed: _saving != null ? null : () => _save('${f['key']}', '${f['name']}'),
                            ),
                          ]),
                        ),
                      const SizedBox(height: 8),
                      OutlinedButton.icon(
                        onPressed: _saving != null ? null : () => _save('all', _bundle!),
                        icon: _saving == 'all' ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.folder_zip_outlined, size: 18),
                        label: const Text('Download everything (.zip)'),
                      ),
                    ]),
    );
  }
}

/// Something to watch or read, over the screen.
class MediaDialog extends StatelessWidget {
  const MediaDialog({super.key, required this.title, required this.child});
  final String title;
  final Widget child;
  @override
  Widget build(BuildContext context) => Dialog(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxWidth: 420, maxHeight: MediaQuery.sizeOf(context).height * .85),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Row(children: [
              Expanded(child: Padding(padding: const EdgeInsets.only(left: 16), child: Text(title, style: Theme.of(context).textTheme.titleMedium))),
              IconButton(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)),
            ]),
            Flexible(child: Padding(padding: const EdgeInsets.fromLTRB(16, 0, 16, 16), child: child)),
          ]),
        ),
      );
}
