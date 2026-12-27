import 'package:flutter/material.dart';
import '../saas/help.dart';
import '../main.dart';
import '../widgets/common.dart';

/// The full guide: the same content, in the same place, on phone and desktop.
class GuideScreen extends StatelessWidget {
  const GuideScreen({super.key});

  /// The same steps for the hosted service, where nothing is installed and the voice is included.
  static const hostedTips = {
    '2 · Voice': ('Narration for every scene, in the voice you choose.', ['Pick a voice in the Voice step and play the sample sentence.', 'Changing the voice or pace makes the narration again and keeps your pictures.']),
    '4 · Video': ('Makes the video with captions and sound, then checks it.', ['A long video takes a while. You can leave the app; we keep working.', 'Anything that fails a check is listed with the scene it belongs to.']),
  };

  static const steps = [
    _G(Icons.edit_note, '1 · Script', 'Say what the video is about. The AI writes a scene-by-scene script and checks every real-world claim against the web before it passes.', [
      'Tap any scene to edit it. Only the steps that depend on your edit rebuild; "Why?" shows the chain.',
      '"Edit with AI" proposes a change you review as a diff, limited to the scenes you pick.',
      '"Try 3 versions" writes alternatives and scores them blind; "Quality review" scores the script out of 100 and lists fixable issues.',
      'History restores any earlier script.',
    ]),
    _G(Icons.record_voice_over_outlined, '2 · Voice', 'Narration for every scene, spoken by the narrator you choose in Settings → Voice.', [
      'Kokoro is free, natural and runs on the server. ElevenLabs is the most expressive and costs money (the app asks before any paid run).',
      'Settings → Narration pace sets speed, pause between sentences and the beat after each scene. Play the sample sentence before saving.',
      'Changing the voice or pace re-voices the video on its next build and keeps your pictures.',
    ]),
    _G(Icons.image_outlined, '3 · Pictures', 'The look of the video. Explainer styles draw live diagrams that move to the exact words.', [
      'Art direction is chosen per video from the script: light or dark, colours, fonts, backdrop. "New look", "Light" and "Dark" re-pick it.',
      'A presenter (a character) can appear in some scenes. Pick one per video, or set a default in Settings. Use only characters you own.',
      'You can replace any scene with your own image or clip.',
      'The look review checks real frames of every scene and redraws weak ones.',
    ]),
    _G(Icons.movie_outlined, '4 · Video', 'Builds the 1080×1920 video with captions and sound, then runs the checks.', [
      'A long video takes a while to render, especially on a laptop or small server. You can leave the app; the server keeps working.',
      'Anything that fails a check is listed with the scene it belongs to.',
    ]),
    _G(Icons.rocket_launch_outlined, '5 · Publish', 'Title, description and hashtags, plus a final pass over the finished video.', [
      'Blocking problems must be fixed before the app calls the video ready; warnings are advice.',
      'Realistic AI pictures need the platform\'s "AI-generated" disclosure; the publish notes remind you.',
    ]),
  ];

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Guide')),
      body: ListView(children: [
        Constrained(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Shark Shorts Studio', style: t.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w800)),
          const SizedBox(height: 4),
          Text('From a topic to a finished video in five steps. The app always shows the next action; this page explains the rest.', style: t.textTheme.bodyMedium?.copyWith(color: t.colorScheme.onSurfaceVariant)),
          const SizedBox(height: 14),
          for (final s in steps) _Step(Scope.of(context).isSaas && hostedTips[s.title] != null ? _G(s.icon, s.title, hostedTips[s.title]!.$1, hostedTips[s.title]!.$2) : s),
          const SizedBox(height: 4),
          Section(
            title: 'What the marks mean',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _mark(t, Icons.check_circle, Palette.ok, 'Done and up to date.'),
              _mark(t, Icons.sync_problem, Palette.warn, 'Needs updating because something it depends on changed.'),
              _mark(t, Icons.radio_button_unchecked, t.colorScheme.outline, 'Not done yet.'),
              const SizedBox(height: 6),
              Text('On a phone the same marks appear as dots on the bottom bar.', style: t.textTheme.bodySmall),
            ]),
          ),
          const SizedBox(height: 12),
          if (Scope.of(context).isSaas)
            Section(
              title: 'Your plan and your files',
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _bullet(t, 'You can close the app while a video is being made. It keeps going, and is here when you come back.'),
                _bullet(t, 'Changing a video and making it again does not use up another one straight away: each video includes five new versions.'),
                _bullet(t, 'If something fails on our side, it does not use up any of your plan.'),
                _bullet(t, 'Finished videos are removed after a while. Download the ones you want to keep. Your scripts stay.'),
                _bullet(t, 'Only use music, footage, pictures and characters you have the rights to.'),
                const SizedBox(height: 6),
                FilledButton.tonalIcon(onPressed: () => contactSupport(context), icon: const Icon(Icons.support_agent), label: const Text('Contact support')),
              ]),
            )
          else ...[
          Section(
            title: 'Phone, computer, server',
            help: 'The app is the same everywhere; the engine that makes the video runs on a computer or server.',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (Scope.of(context).proMode) _bullet(t, 'Same Wi-Fi: on the computer run "npm run serve -- --lan", then open the "phone:" address, or enter it with the token on the connect screen.'),
              if (Scope.of(context).proMode) _bullet(t, 'From anywhere: run the Docker server on an always-on machine and connect over Tailscale or HTTPS. See docs/SERVER.md in the repository.'),
              _bullet(t, 'The token is the only lock. Keep it private and use a long one on a public server.'),
            ]),
          ),
          const SizedBox(height: 12),
          Section(
            title: 'Costs, limits and problems',
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              _bullet(t, 'Free by default: Kokoro voice and placeholder pictures. Paid engines always ask for confirmation first and show an estimate.'),
              _bullet(t, 'If your AI plan hits its usage limit, the step stops with the reset time. Nothing already made is lost; run it again after the reset.'),
              _bullet(t, 'Settings → the first card lists what is missing on the server (ffmpeg, Chrome, voice) and how to fix it.'),
              _bullet(t, 'Only use music, footage, images and characters you have the rights to; platforms demonetize reused or unlicensed content.'),
            ]),
          ),
          ],
          const SizedBox(height: 24),
        ])),
      ]),
    );
  }

  static Widget _mark(ThemeData t, IconData i, Color c, String text) =>
      Padding(padding: const EdgeInsets.only(bottom: 6), child: Row(children: [Icon(i, color: c, size: 20), const SizedBox(width: 10), Expanded(child: Text(text, style: t.textTheme.bodyMedium))]));

  static Widget _bullet(ThemeData t, String text) =>
      Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('•  '), Expanded(child: Text(text, style: t.textTheme.bodyMedium))]));
}

class _G {
  const _G(this.icon, this.title, this.what, this.tips);
  final IconData icon;
  final String title, what;
  final List<String> tips;
}

class _Step extends StatelessWidget {
  const _Step(this.g);
  final _G g;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      clipBehavior: Clip.antiAlias,
      child: ExpansionTile(
        leading: Icon(g.icon, color: t.colorScheme.primary),
        title: Text(g.title, style: const TextStyle(fontWeight: FontWeight.w700)),
        subtitle: Text(g.what, style: t.textTheme.bodySmall),
        childrenPadding: const EdgeInsets.fromLTRB(18, 0, 18, 14),
        expandedCrossAxisAlignment: CrossAxisAlignment.start,
        children: [for (final tip in g.tips) GuideScreen._bullet(t, tip)],
      ),
    );
  }
}
