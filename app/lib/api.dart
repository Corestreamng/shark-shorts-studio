import 'package:crypto/crypto.dart';
import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;

typedef Json = Map<String, dynamic>;
const _unset = Object();

/// A message already explained in a dialog, so it is not repeated at the bottom of the screen.
String? explainedInDialog;

class ApiException implements Exception {
  ApiException(this.message, [this.status, this.data]);
  final String message;
  final int? status;
  final Json? data;
  @override
  String toString() => message;
}

/// Thin client for the shark-shorts-studio server. Media URLs carry the token as a query param
/// because browsers can't attach headers to <img>/<video>.
class Api {
  Api(String baseUrl, this.token, {this.mediaKey, this.onSignedOut, this.onLimit}) : base = baseUrl.replaceAll(RegExp(r'/+$'), '');
  final String base;
  final String token;
  /// Hosted service only: a second key that can do nothing but read, used to sign media links.
  final String? mediaKey;
  final void Function()? onSignedOut;
  /// Hosted service only: the person's plan stopped something.
  final void Function(ApiException e)? onLimit;

  Map<String, String> get _h => {'Authorization': 'Bearer $token', 'Content-Type': 'application/json'};

  Future<dynamic> _send(String method, String path, {Object? body, Map<String, String>? headers, Uint8List? bytes}) async {
    final req = http.Request(method, Uri.parse('$base/api$path'));
    req.headers.addAll({..._h, ...?headers});
    if (bytes != null) {
      req.bodyBytes = bytes;
    } else if (body != null) {
      req.body = jsonEncode(body);
    }
    http.StreamedResponse streamed;
    try {
      streamed = await req.send().timeout(const Duration(minutes: 5));
    } catch (_) {
      throw ApiException(mediaKey != null ? "We can't reach the service. Check your internet connection and try again." : "Can't reach the studio server at $base. Is `npm run serve` running?");
    }
    final text = await streamed.stream.bytesToString();
    dynamic data;
    try {
      data = text.isEmpty ? null : jsonDecode(text);
    } catch (_) {
      data = null;
    }
    if (streamed.statusCode >= 400) {
      final msg = data is Map && data['error'] != null ? '${data['error']}' : 'Server error ${streamed.statusCode}';
      if (streamed.statusCode == 401) onSignedOut?.call();
      final failure = ApiException(streamed.statusCode == 401 && mediaKey == null ? 'Wrong token. Copy it from the terminal where the server runs.' : msg, streamed.statusCode, data is Map<String, dynamic> ? data : null);
      if (failure.data?['limit'] != null && onLimit != null) {
        explainedInDialog = msg;
        onLimit!(failure);
      }
      throw failure;
    }
    return data;
  }

  Future<Json> health() async => (await _send('GET', '/health')) as Json;
  /// One page of videos: {items, total (matching), all (every video)}. The server searches and filters.
  Future<Json> videos({int page = 1, String search = '', String state = ''}) async {
    final got = await _send('GET', '/projects?${Uri(queryParameters: {'page': '$page', 'q': search, 'state': state}).query}');
    // An older studio on another computer sends everything at once.
    return got is List ? {'items': got, 'total': got.length, 'all': got.length} : got as Json;
  }
  Future<Json> catalog() async => (await _send('GET', '/catalog')) as Json;
  Future<Json> createProject(String format, String topic, String? notes, {String? style, String? dramaStyle, int? durationSeconds, String? narrativeMode, String? visualEngine, bool? skipAutoReview, String? assetsDir, String? docsDir, Json? conversation}) async =>
      (await _send('POST', '/projects', body: {'format': format, 'topic': topic, 'notes': ?notes, 'style': ?style, 'dramaStyle': ?dramaStyle, 'durationSeconds': ?durationSeconds, 'narrativeMode': ?narrativeMode, 'visualEngine': ?visualEngine, 'skipAutoReview': ?skipAutoReview, 'assetsDir': ?assetsDir, 'docsDir': ?docsDir, 'conversation': ?conversation})) as Json;
  Future<Json> setDuration(String slug, int? durationSeconds) async =>
      (await _send('PUT', '/projects/$slug/brief', body: {'durationSeconds': durationSeconds})) as Json;
  Future<Json> updateBrief(
    String slug, {
    String? topic,
    Object? notes = _unset,
    String? format,
    String? style,
    String? dramaStyle,
    int? durationSeconds,
    String? renderQuality,
    Object? narrativeMode = _unset,
    Object? visualEngine = _unset,
    Object? skipAutoReview = _unset,
    Object? assetsDir = _unset,
    Object? conversation = _unset,
  }) async =>
      (await _send('PUT', '/projects/$slug/brief', body: {
        'topic': ?topic,
        if (notes != _unset) 'notes': notes,
        'format': ?format,
        'style': ?style,
        'dramaStyle': ?dramaStyle,
        'durationSeconds': ?durationSeconds,
        'renderQuality': ?renderQuality,
        if (narrativeMode != _unset) 'narrativeMode': narrativeMode,
        if (visualEngine != _unset) 'visualEngine': visualEngine,
        if (skipAutoReview != _unset) 'skipAutoReview': skipAutoReview,
        if (assetsDir != _unset) 'assetsDir': assetsDir,
        if (conversation != _unset) 'conversation': conversation,
      })) as Json;
  Future<Json> setConversation(String slug, Json? conversation) async =>
      (await _send('PUT', '/projects/$slug/brief', body: {'conversation': conversation})) as Json;
  /// [speed] below 1 is faster, above 1 slower; 1 or nothing means the voice's own pace.
  Future<Json> setNarrator(String slug, String? voice, [double? speed]) async => (await _send('PUT', '/projects/$slug/brief', body: {'kokoroVoice': voice, 'voiceSpeed': speed})) as Json;
  Future<Json> setStyles(String slug, {String? style, String? dramaStyle, Object? styleOptions = _unset}) async =>
      (await _send('PUT', '/projects/$slug/brief', body: {
        'style': ?style,
        'dramaStyle': ?dramaStyle,
        if (styleOptions != _unset) 'styleOptions': styleOptions,
      })) as Json;
  Future<Json> setMediaFolders(String slug, {String? assetsDir, String? docsDir}) async =>
      (await _send('PUT', '/projects/$slug/brief', body: {'assetsDir': assetsDir, 'docsDir': ?docsDir})) as Json;
  Future<Json> scanAssetsFolder(String slug, {String? dir, String? docsDir}) async {
    final q = <String, String>{if (dir != null && dir.isNotEmpty) 'dir': dir, if (docsDir != null && docsDir.isNotEmpty) 'docsDir': docsDir};
    final qs = q.isEmpty ? '' : '?${Uri(queryParameters: q).query}';
    return (await _send('GET', '/projects/$slug/assets-folder$qs')) as Json;
  }
  Future<Json> importProjectAssets(String slug, {String? assetsDir, String? docsDir, List<Json>? assignments}) async =>
      (await _send('POST', '/projects/$slug/assets/import', body: {'assetsDir': ?assetsDir, 'docsDir': ?docsDir, 'assignments': ?assignments})) as Json;
  Future<Json> project(String slug) async => (await _send('GET', '/projects/$slug')) as Json;
  Future<void> deleteProject(String slug) => _send('DELETE', '/projects/$slug');
  Future<Json> saveScript(String slug, Json script, String reason) async =>
      (await _send('PUT', '/projects/$slug/script', body: {'script': script, 'reason': reason})) as Json;
  Future<Json> revise(String slug, String instruction, {List<String> scenes = const [], bool allowGlobal = false}) async =>
      (await _send('POST', '/projects/$slug/revise', body: {'instruction': instruction, 'scenes': scenes, 'allowGlobal': allowGlobal})) as Json;
  Future<Json> restore(String slug, int rev) async => (await _send('POST', '/projects/$slug/history/$rev/restore', body: {})) as Json;
  Future<Json> history(String slug, int rev) async => (await _send('GET', '/projects/$slug/history/$rev')) as Json;
  Future<Json> plan(String slug, {String? trace}) async =>
      (await _send('GET', '/projects/$slug/plan${trace != null ? '/${Uri.encodeComponent(trace)}' : ''}')) as Json;
  Future<Json> run(String slug, String stage, {bool force = false, bool confirm = false, int? n, int? a, int? b, String? quality}) async =>
      (await _send('POST', '/projects/$slug/run', body: {'stage': stage, 'force': force, 'confirm': confirm, 'n': ?n, 'a': ?a, 'b': ?b, 'quality': ?quality})) as Json;
  Future<Json> applyVariant(String slug, String id) async => (await _send('POST', '/projects/$slug/variants/$id/apply', body: {})) as Json;
  Future<void> uploadReference(String slug, Uint8List bytes, String mime) =>
      _send('PUT', '/projects/$slug/reference', bytes: bytes, headers: {'Content-Type': mime});
  Future<void> removeReference(String slug) => _send('DELETE', '/projects/$slug/reference');
  Future<Json?> job(String slug) async => (await _send('GET', '/projects/$slug/job')) as Json?;
  Future<Json?> cancelJob(String slug) async => (await _send('DELETE', '/projects/$slug/job')) as Json?;
  Future<void> uploadAsset(String slug, String scene, Uint8List bytes, String mime) =>
      _send('PUT', '/projects/$slug/assets/$scene', bytes: bytes, headers: {'Content-Type': mime});
  Future<void> removeAsset(String slug, String scene) => _send('DELETE', '/projects/$slug/assets/$scene');
  Future<Json> picturePrompts(String slug, String scene) async => (await _send('GET', '/projects/$slug/pictures/$scene/prompt')) as Json;
  Future<void> addPictureNote(String slug, String scene, String text) => _send('POST', '/projects/$slug/pictures/$scene/notes', body: {'text': text});
  Future<void> setPictureNote(String slug, String scene, String id, bool done) => _send('PUT', '/projects/$slug/pictures/$scene/notes/$id', body: {'done': done});
  Future<void> deletePictureNote(String slug, String scene, String id) => _send('DELETE', '/projects/$slug/pictures/$scene/notes/$id');
  Future<Json> redrawPicture(String slug, String scene, {bool fresh = false, bool confirm = false}) async =>
      (await _send('POST', '/projects/$slug/pictures/$scene/redraw', body: {'fresh': fresh, 'confirm': confirm})) as Json;
  Future<void> undoPicture(String slug, String scene) => _send('POST', '/projects/$slug/pictures/$scene/undo', body: {});
  Future<Json> settings() async => (await _send('GET', '/settings')) as Json;
  Future<Json> llmModels({String? provider, String? baseUrl}) async {
    final q = <String, String>{if (provider != null && provider.isNotEmpty) 'provider': provider, if (baseUrl != null && baseUrl.trim().isNotEmpty) 'baseUrl': baseUrl.trim()};
    final qs = q.isEmpty ? '' : '?${Uri(queryParameters: q).query}';
    return (await _send('GET', '/settings/models$qs')) as Json;
  }
  Future<Json> saveSettings(Json body) async => (await _send('PUT', '/settings', body: body)) as Json;
  Future<Json> saveKeys(Map<String, String> keys) async => (await _send('PUT', '/settings/keys', body: keys)) as Json;
  /// Ping the selected AI provider (with optional unsaved form overrides) to confirm it works immediately.
  Future<Json> testLlm({String? provider, Map<String, String>? overrides}) async =>
      (await _send('POST', '/settings/test-llm', body: {
        if (provider != null && provider.isNotEmpty) 'provider': provider,
        if (overrides != null && overrides.isNotEmpty) 'overrides': overrides,
      })) as Json;
  /// Voice a sample sentence at [pace] (not saved). Returns words, duration, wordsPerSecond and an `audio` path.
  Future<Json> previewPace(Json pace, {String? text, String? voice, String? engine}) async =>
      (await _send('POST', '/settings/pace-preview', body: {'pace': pace, if (text != null && text.trim().isNotEmpty) 'text': text, 'voice': ?voice, 'engine': ?engine})) as Json;
  /// Audition one speaker's voice on a sample line (not saved). Returns words, duration and an `audio` path.
  Future<Json> previewCastVoice(String slug, String speakerId, {String? voice, String? text, double? speed}) async =>
      (await _send('POST', '/projects/$slug/cast/preview', body: {'speakerId': speakerId, 'voice': ?voice, if (text != null && text.trim().isNotEmpty) 'text': text, 'speed': ?speed})) as Json;
  Future<Json> presenters() async => (await _send('GET', '/presenters')) as Json;
  Future<Json> uploadPresenter(String id, Uint8List bytes, String mime) async =>
      (await _send('PUT', '/presenters/$id', bytes: bytes, headers: {'Content-Type': mime})) as Json;
  Future<Json> deletePresenter(String id) async => (await _send('DELETE', '/presenters/$id')) as Json;
  String presenterPreviewUrl(String path, [int bust = 0]) => mediaUrl(path, bust);
  /// [presenter] is 'none', 'default' or {'id': …, 'side'?: …, 'frequency'?: …, 'prop'?: …}. Returns the project.
  Future<Json> setProjectPresenter(String slug, Object presenter) async =>
      (await _send('PUT', '/projects/$slug/presenter', body: {'presenter': presenter})) as Json;
  /// Re-pick this video's art direction from its script (an AI call). Returns the project.
  Future<Json> direct(String slug, {String? mode}) async =>
      (await _send('POST', '/projects/$slug/direct', body: {'mode': ?mode})) as Json;
  /// Save [pace] as the default; null resets to the measured defaults.
  Future<Json> cliStatus() async => (await _send('GET', '/cli')) as Json;
  Future<Json> cliInstall() async => (await _send('POST', '/cli', body: {})) as Json;
  Future<Json> cliRemove() async => (await _send('DELETE', '/cli')) as Json;
  Future<Json> installVoice({bool small = false}) async => (await _send('POST', '/settings/install-voice', body: {'small': small})) as Json;
  Future<Json> voiceInstallStatus() async => (await _send('GET', '/settings/install-voice')) as Json;
  Future<Json> resources() async => (await _send('GET', '/resources')) as Json;
  Future<Json> piperVoices({String? family, String? query}) async {
    final q = <String, String>{if (family != null && family.isNotEmpty) 'family': family, if (query != null && query.trim().isNotEmpty) 'q': query.trim()};
    final qs = q.isEmpty ? '' : '?${Uri(queryParameters: q).query}';
    return (await _send('GET', '/resources/piper-voices$qs')) as Json;
  }
  Future<Json> installResource(String id, {Json params = const {}}) async =>
      (await _send('POST', '/resources/install', body: {'id': id, ...params})) as Json;
  Future<Json> removeResource(String id, {Json params = const {}}) async =>
      (await _send('POST', '/resources/remove', body: {'id': id, ...params})) as Json;
  Future<Json> moveDataDir(String to, {bool move = true}) async =>
      (await _send('POST', '/resources/data-dir', body: {'to': to, 'move': move})) as Json;
  Future<Json> savePace(Json? pace) async => (await _send('PUT', '/settings', body: {'voice': {'pace': pace}})) as Json;

  /// A link a player, image or browser can open without the token in it: signed for this one path
  /// and expiring within six hours (src/lib/signed.ts checks it). The expiry moves once an hour, so
  /// a picture keeps the same URL, and stays cached, between rebuilds.
  String mediaUrl(String path, [int bust = 0]) {
    final q = path.indexOf('?');
    final route = '/api${q < 0 ? path : path.substring(0, q)}';
    final url = Uri.parse('$base$route');
    final exp = (DateTime.now().millisecondsSinceEpoch ~/ 3600000 + 6) * 3600;
    // The server signs the path it receives, which includes any prefix only the proxy knows about: so sign from /api.
    final mac = Hmac(sha256, utf8.encode(mediaKey ?? token)).convert(utf8.encode('${Uri.parse('http://x$route').path}\n$exp'));
    final sig = base64Url.encode(mac.bytes).replaceAll('=', '');
    return '$url?${q < 0 ? '' : '${path.substring(q + 1)}&'}${mediaKey != null ? 'u=${token.split('.').first}&' : ''}s=$exp.$sig${bust > 0 ? '&v=$bust' : ''}';
  }
  String downloadUrl(String slug, String key) => mediaUrl('/projects/$slug/download/$key');
  Future<Json> downloads(String slug) async => (await _send('GET', '/projects/$slug/downloads')) as Json;
  /// Ask for a "try it" preview. peek:true only checks whether one already exists; nothing is started.
  Future<Json> previewRequest(String slug, {required String kind, String? style, int? scenes, bool peek = false}) async =>
      (await _send('POST', '/projects/$slug/preview', body: {'kind': kind, 'style': ?style, 'scenes': ?scenes, if (peek) 'peek': true})) as Json;
  String previewUrl(String slug, String key, String kind) => mediaUrl('/projects/$slug/preview/$key', 0).replaceFirst('?', '?kind=$kind&');
  String stylePosterUrl(String id) => mediaUrl('/styles/$id/poster');
  String stylePreviewUrl(String id) => mediaUrl('/styles/$id/preview');
  String videoUrl(String slug, int bust) => mediaUrl('/projects/$slug/video', bust);
  String silentVideoUrl(String slug, int bust) => mediaUrl('/projects/$slug/silent', bust);
  String audioOnlyUrl(String slug, int bust) => mediaUrl('/projects/$slug/audio', bust);
  String srtUrl(String slug, int bust) => mediaUrl('/projects/$slug/srt', bust);
  Future<void> editPublishKit(String slug, Json changes) => _send('PUT', '/projects/$slug/publish-kit', body: changes);
  String voiceClipUrl(String slug, String scene, int bust) => mediaUrl('/projects/$slug/voice-clip/$scene', bust);
  String frameUrl(String slug, String scene, int bust) => mediaUrl('/projects/$slug/frame/$scene', bust);
  String assetUrl(String slug, String scene, int bust) => mediaUrl('/projects/$slug/assets/$scene', bust);
  Future<Json> outputs(String slug) async => (await _send('GET', '/projects/$slug/outputs')) as Json;
  Future<Json> srt(String slug) async => (await _send('GET', '/projects/$slug/srt')) as Json;
  Future<void> setPosted(String slug, bool posted) => _send('PUT', '/projects/$slug/posted', body: {'posted': posted});
  Future<Json> setChecklist(String slug, String title, List<String> completed) async =>
      (await _send('PUT', '/projects/$slug/publish/checklist', body: {'title': title, 'completed': completed})) as Json;
}
