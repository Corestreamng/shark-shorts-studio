import 'package:flutter/material.dart';
import '../../api.dart';
import '../../widgets/common.dart';
import '../presenter_picker.dart';

/// Visuals, Presenters & Brand tab: creative defaults kept together in one place.
class BrandTab extends StatelessWidget {
  const BrandTab({
    super.key,
    required this.settings,
    required this.image,
    required this.openAiKeyCtrl,
    required this.geminiKeyCtrl,
    required this.nameCtrl,
    required this.handleCtrl,
    required this.nicheCtrl,
    required this.onImageChanged,
    required this.onSaveImage,
    required this.onRemoveOpenAiKey,
    required this.onRemoveGeminiKey,
    required this.onSaveChannel,
    required this.onPresenterSaved,
  });

  final Json settings;
  final String image;
  final TextEditingController openAiKeyCtrl;
  final TextEditingController geminiKeyCtrl;
  final TextEditingController nameCtrl;
  final TextEditingController handleCtrl;
  final TextEditingController nicheCtrl;
  final ValueChanged<String> onImageChanged;
  final VoidCallback onSaveImage;
  final VoidCallback onRemoveOpenAiKey;
  final VoidCallback onRemoveGeminiKey;
  final VoidCallback onSaveChannel;
  final ValueChanged<Json> onPresenterSaved;

  @override
  Widget build(BuildContext context) {
    final keys = settings['keys'] as Json;
    final hasOpenAi = keys['OPENAI_API_KEY'] == true;
    final hasGemini = keys['GEMINI_API_KEY'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Section(
        title: 'Pictures',
        help: 'Drawn looks (Explainer and HyperFrames code) do not need this. For picture-based looks, upload your own per scene or connect Gemini/OpenAI.',
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          DropdownButtonFormField<String>(
            initialValue: const ['placeholder', 'auto', 'gemini', 'openai'].contains(image) ? image : 'placeholder',
            isExpanded: true,
            decoration: const InputDecoration(labelText: 'Image source'),
            items: const [
              DropdownMenuItem(value: 'placeholder', child: Text('Placeholder art / my uploads', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'auto', child: Text('Automatic (use any connected image key)', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'gemini', child: Text('Gemini image generation (paid)', overflow: TextOverflow.ellipsis)),
              DropdownMenuItem(value: 'openai', child: Text('OpenAI image generation (paid)', overflow: TextOverflow.ellipsis)),
            ],
            onChanged: (v) => onImageChanged(v ?? 'placeholder'),
          ),
          if (image == 'gemini' || image == 'auto') ...[
            const SizedBox(height: 10),
            TextField(
              controller: geminiKeyCtrl,
              obscureText: true,
              decoration: InputDecoration(
                labelText: 'Gemini API key',
                helperText: hasGemini ? 'Saved ✓ — leave blank to keep' : null,
                suffixIcon: hasGemini ? IconButton(tooltip: 'Remove saved key', icon: const Icon(Icons.delete_outline), onPressed: onRemoveGeminiKey) : null,
              ),
            ),
          ],
          if (image == 'openai' || image == 'auto') ...[
            const SizedBox(height: 10),
            TextField(
              controller: openAiKeyCtrl,
              obscureText: true,
              decoration: InputDecoration(
                labelText: 'OpenAI API key',
                helperText: hasOpenAi ? 'Saved ✓ — leave blank to keep' : null,
                suffixIcon: hasOpenAi ? IconButton(tooltip: 'Remove saved key', icon: const Icon(Icons.delete_outline), onPressed: onRemoveOpenAiKey) : null,
              ),
            ),
          ],
          const SizedBox(height: 10),
          Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: onSaveImage, child: const Text('Save'))),
        ]),
      ),
      if (settings['presenters'] is Map) ...[
        const SizedBox(height: 12),
        PresenterSettingsCard(key: ValueKey(settings['presenters'].toString()), view: settings['presenters'] as Json, onSaved: onPresenterSaved),
      ],
      const SizedBox(height: 12),
      Section(
        title: 'Your channel',
        help: 'Used for the watermark and hashtags.',
        child: Column(children: [
          TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Channel name')),
          const SizedBox(height: 10),
          TextField(controller: handleCtrl, decoration: const InputDecoration(labelText: 'Handle', hintText: '@yourchannel')),
          const SizedBox(height: 10),
          TextField(controller: nicheCtrl, decoration: const InputDecoration(labelText: 'Niche', hintText: 'productivity, mythology…')),
          const SizedBox(height: 12),
          Align(alignment: Alignment.centerRight, child: FilledButton(onPressed: onSaveChannel, child: const Text('Save channel'))),
        ]),
      ),
    ]);
  }
}
