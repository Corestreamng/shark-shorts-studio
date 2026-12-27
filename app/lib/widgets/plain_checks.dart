import '../api.dart';

/// What each of the studio's readiness checks means to the person using it: a name and what to do.
const _plain = {
  'ffmpeg': ('Video tools', 'The tools that put your video together are not installed.'),
  'hyperframes': ('Video builder', 'The part that draws your video is not installed.'),
  'chrome': ('Chrome browser', 'Install Google Chrome, or download the browser under Resources.'),
  'explainer-video': ('Extra video looks', 'Optional extra looks. Add them under Resources.'),
  'llm': ('AI writer', 'Connect an AI so it can write your scripts.'),
  'llm-vision': ('AI picture checker', 'Optional: an AI that can see, to check your pictures.'),
  'tts': ('Voice', 'Set up a voice to read your scripts.'),
  'image': ('Pictures', 'Optional: connect a picture maker, or add your own pictures.'),
  'video-slot': ('AI video clips', 'Optional.'),
};

(String, String) plainCheck(Json c) => _plain['${c['id']}'] ?? ('${c['label']}', '${c['hint'] ?? ''}');
