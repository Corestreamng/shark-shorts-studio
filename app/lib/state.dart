import 'dart:async';
import 'package:flutter/widgets.dart' show GlobalKey, NavigatorState;
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'widgets/job_card.dart' show humanizeJobSlug;
import 'api.dart';
import 'engine_stub.dart' if (dart.library.io) 'engine_io.dart';
import 'saas/help.dart' show showLimit;
import 'saas/saas_api.dart';
import 'saas/session.dart';

/// Lets the app open a page or dialog from outside a screen.
final appNavigator = GlobalKey<NavigatorState>();

/// App-wide state: connection, project list, and the open project with its running job.
class AppState extends ChangeNotifier {
  AppState({SaasApi? service}) {
    final hosted = service ?? (saasApiUrl.isEmpty ? null : SaasApi(saasApiUrl));
    if (hosted != null) saas = SaasSession(hosted, onSignedIn: _signedIn);
  }

  /// Set in the hosted (SaaS) build only; null means self-host.
  SaasSession? saas;
  bool get isSaas => saas != null;
  /// Hosted service: plan, what is left, AI choice and receipts.
  Json? account;
  void setAccount(Json a) {
    account = a;
    _followAccount();
    notifyListeners();
  }

  /// Simple or Pro view is saved to the account, so it follows the customer between devices.
  void _followAccount() {
    final view = (account?['user'] as Map?)?['view'];
    if (view != null) proMode = view == 'pro';
  }

  Future<void> _signedIn(Json session) async {
    final a = Api(saas!.api.base, '${session['token']}', mediaKey: '${session['mediaKey']}', onSignedOut: () => signOut(tellServer: false), onLimit: (e) {
      final c = appNavigator.currentContext;
      if (c != null) showLimit(c, e);
    });
    api = a;
    try {
      await refreshProjects();
    } on ApiException catch (e) {
      saas!.error = e.message;
      api = null;
    }
    notifyListeners();
  }

  Future<void> signOut({bool tellServer = true}) async {
    if (api == null) return;
    api = null;
    account = null;
    projects = [];
    videoCount = videoTotal = 0;
    videoSearch = videoFilter = '';
    _videoPages = 1;
    project = null;
    job = null;
    _poll?.cancel();
    _homePoll?.cancel();
    _homePoll = null;
    _dismissedJobIds.clear();
    notifyListeners();
    await saas!.forget(tellServer: tellServer);
  }

  Api? api;
  String? connectError;
  /// The videos shown on the home page: the pages asked for, of those matching the search.
  List<Json> projects = [];
  int videoTotal = 0, videoCount = 0, _videoPages = 1, _videoAsk = 0;
  String videoSearch = '', videoFilter = '';
  bool videosBusy = false;
  Json? health;
  Json? catalog;
  bool loading = false;
  /// When false (Simple mode), hides technical prompts/locks/raw logs; errors and progress stay visible.
  bool proMode = false;
  /// True on the first launch of a studio that still needs connecting, until the person moves on.
  bool showSetup = false;

  // open project
  Json? project;
  String? slug;
  Json? job;
  int mediaVersion = 1;
  Timer? _poll;
  Timer? _homePoll;
  bool _homePolling = false;
  final Set<String> _dismissedJobIds = {};

  final _engine = LocalEngine();
  bool get hasLocalEngine => _engine.managed;
  bool get canStartLocalEngine => _engine.available;
  String? get engineError => _engine.lastError;
  bool get connected => api != null;
  Json? get review => project?['review'] as Json?;
  List<Json> get variants => ((project?['variants'] as List?) ?? []).cast<Json>();
  Json get plan => (project?['plan'] as Json?) ?? {};
  List<Json> get nodes => ((plan['nodes'] as List?) ?? []).cast<Json>();
  bool get busy => job != null && job!['state'] == 'running';

  /// All recent jobs known to the app (active jobs first, excluding dismissed finished/failed banners).
  List<Json> get recentJobs {
    final raw = (health?['jobs'] as List?)?.cast<Json>() ?? const [];
    final list = <Json>[];
    final seen = <String>{};
    void add(Json? j) {
      if (j == null) return;
      final id = '${j['id'] ?? ''}';
      final key = id.isNotEmpty ? id : '${j['slug'] ?? ''}:${j['stage'] ?? ''}';
      if (!seen.add(key)) return;
      final isRunning = j['state'] == 'running';
      if (!isRunning && id.isNotEmpty && _dismissedJobIds.contains(id)) return;
      list.add(j);
    }
    add(job);
    for (final j in raw) {
      add(j);
    }
    add(health?['job'] as Json?);
    list.sort((a, b) {
      final ar = a['state'] == 'running' ? 0 : 1;
      final br = b['state'] == 'running' ? 0 : 1;
      return ar.compareTo(br);
    });
    return list;
  }

  /// Human-readable video title for any job, without needing to open the project.
  String jobTitle(Json j) {
    final direct = '${j['title'] ?? ''}'.trim();
    if (direct.isNotEmpty) return direct;
    final s = '${j['slug'] ?? ''}';
    if (s.isNotEmpty && s == slug && project != null) {
      final sc = (project!['script'] as Json?)?['title'] as String?;
      final tp = (project!['brief'] as Json?)?['topic'] as String?;
      if (sc != null && sc.trim().isNotEmpty) return sc.trim();
      if (tp != null && tp.trim().isNotEmpty) return tp.trim();
    }
    for (final p in projects) {
      if ('${p['slug'] ?? ''}' == s) {
        final t = '${p['title'] ?? p['topic'] ?? ''}'.trim();
        if (t.isNotEmpty) return t;
      }
    }
    return humanizeJobSlug(s);
  }

  void dismissJob(String id) {
    if (id.isNotEmpty) _dismissedJobIds.add(id);
    notifyListeners();
  }

  Future<void> cancelAnyJob(String targetSlug) async {
    if (api == null || targetSlug.isEmpty) return;
    final j = await api!.cancelJob(targetSlug);
    if (slug == targetSlug) {
      job = j;
      _poll?.cancel();
    }
    notifyListeners();
    try {
      health = await api!.health();
    } catch (_) {}
    if (slug == targetSlug) {
      await reload();
    } else {
      await _reloadVideos();
    }
    _syncHomePolling();
    notifyListeners();
  }

  Future<void> retryJob(String targetSlug, String stage) async {
    if (api == null || targetSlug.isEmpty) return;
    final j = await api!.run(targetSlug, stage);
    if (slug == targetSlug) {
      job = j;
      notifyListeners();
      _startPolling();
    } else {
      try {
        health = await api!.health();
      } catch (_) {}
      _syncHomePolling();
      notifyListeners();
    }
  }

  void _syncHomePolling() {
    final hasActive = slug == null && api != null && recentJobs.any((j) => j['state'] == 'running');
    if (hasActive && _homePoll == null) {
      _homePoll = Timer.periodic(const Duration(seconds: 6), (_) async {
        if (_homePolling || api == null || slug != null) return;
        _homePolling = true;
        try {
          final prevActive = recentJobs.any((j) => j['state'] == 'running');
          health = await api!.health();
          final nowActive = recentJobs.any((j) => j['state'] == 'running');
          notifyListeners();
          if (prevActive && !nowActive) {
            _homePoll?.cancel();
            _homePoll = null;
            await _reloadVideos();
          }
        } catch (_) {
          // next tick will try again
        } finally {
          _homePolling = false;
        }
      });
    } else if (!hasActive && _homePoll != null) {
      _homePoll?.cancel();
      _homePoll = null;
    }
  }

  Future<void> restore() async {
    final p = await SharedPreferences.getInstance();
    proMode = p.getBool('proMode') ?? false;
    if (isSaas) {
      final saved = await saas!.restore();
      if (saved != null) await _signedIn(saved);
      notifyListeners();
      return;
    }
    final local = await _engine.start();
    if (local != null && await connect(local.url, local.token, quiet: false, persist: false)) {
      await _offerSetup();
      notifyListeners();
      return;
    }
    var url = p.getString('url');
    var token = p.getString('token');
    // Served by the studio server itself (phone opens http://ip:8787/?token=…): same origin, token in the URL.
    if (kIsWeb) {
      final q = Uri.base.queryParameters['token'];
      if (q != null && q.isNotEmpty) {
        token = q;
        url = Uri.base.origin;
      } else if (url == null && Uri.base.host.isNotEmpty && Uri.base.port != 0) {
        url = Uri.base.origin;
      }
    }
    if (url != null && token != null) await connect(url, token, quiet: true);
    await _offerSetup();
    notifyListeners();
  }

  Future<void> _offerSetup() async {
    final p = await SharedPreferences.getInstance();
    if (api == null || (p.getBool('setupSeen') ?? false) || videoCount > 0) return;
    final checks = (((health?['doctor'] as Json?)?['checks'] as List?) ?? const []).cast<Json>();
    showSetup = checks.any((c) => c['ok'] != true && c['required'] == true);
  }

  Future<void> finishSetup() async {
    showSetup = false;
    notifyListeners();
    final p = await SharedPreferences.getInstance();
    await p.setBool('setupSeen', true);
  }

  Future<bool> connect(String url, String token, {bool quiet = false, bool persist = true}) async {
    final a = Api(url.trim(), token.trim());
    try {
      health = await a.health();
      api = a;
      connectError = null;
      if (persist) {
        final p = await SharedPreferences.getInstance();
        await p.setString('url', a.base);
        await p.setString('token', a.token);
      }
      await refreshProjects();
      notifyListeners();
      return true;
    } on ApiException catch (e) {
      if (!quiet) connectError = e.message;
      api = null;
      notifyListeners();
      return false;
    }
  }

  Future<void> disconnect() async {
    await _engine.stop();
    final p = await SharedPreferences.getInstance();
    await p.remove('token');
    api = null;
    projects = [];
    videoCount = videoTotal = 0;
    videoSearch = videoFilter = '';
    _videoPages = 1;
    notifyListeners();
  }

  Future<bool> retryLocalEngine() async {
    await _engine.stop();
    final local = await _engine.start();
    if (local != null) return connect(local.url, local.token, quiet: false, persist: false);
    notifyListeners();
    return false;
  }

  Future<void> setProMode(bool value) async {
    proMode = value;
    notifyListeners();
    final p = await SharedPreferences.getInstance();
    await p.setBool('proMode', value);
    if (isSaas && saas!.token != null) {
      (account?['user'] as Map?)?['view'] = value ? 'pro' : 'simple';
      try {
        await saas!.api.updateAccount(saas!.token!, {'view': value ? 'pro' : 'simple'});
      } on ApiException {
        // kept on this device; saved with the next change
      }
    }
  }

  Future<void> stopEngine() => _engine.stop();

  Future<void> _loadVideos() async {
    final mine = ++_videoAsk;
    final rows = <Json>[];
    var total = 0, count = 0;
    for (var page = 1; page <= _videoPages; page++) {
      final got = await api!.videos(page: page, search: videoSearch, state: videoFilter);
      rows.addAll((got['items'] as List).cast<Json>());
      total = (got['total'] as num).toInt();
      count = (got['all'] as num).toInt();
      if (rows.length >= total) break;
    }
    // A newer search overtook this one.
    if (mine != _videoAsk) return;
    projects = rows;
    videoTotal = total;
    videoCount = count;
  }

  Future<void> _reloadVideos() async {
    videosBusy = true;
    notifyListeners();
    try {
      await _loadVideos();
    } on ApiException {
      // what is shown stays; pulling to refresh says why
    } finally {
      videosBusy = false;
      notifyListeners();
    }
  }

  Future<void> findVideos(String search, String filter) {
    videoSearch = search;
    videoFilter = filter;
    _videoPages = 1;
    return _reloadVideos();
  }

  Future<void> moreVideos() {
    _videoPages++;
    return _reloadVideos();
  }

  Future<void> refreshProjects() async {
    loading = true;
    notifyListeners();
    try {
      await _loadVideos();
      health = await api!.health();
      catalog ??= await api!.catalog();
      if (isSaas && saas!.token != null) {
        try {
          account = await saas!.api.account(saas!.token!);
          _followAccount();
        } on ApiException {
          // the home page works without it
        }
      }
    } finally {
      loading = false;
      _syncHomePolling();
      notifyListeners();
    }
  }

  Future<void> open(String s) async {
    _homePoll?.cancel();
    _homePoll = null;
    slug = s;
    focusScene = null;
    project = null;
    job = null;
    notifyListeners();
    await reload();
    if (project?['job'] != null && (project!['job'] as Json)['state'] == 'running') _startPolling();
  }

  void close() {
    _poll?.cancel();
    slug = null;
    project = null;
    job = null;
    _syncHomePolling();
  }

  Future<void> reload() async {
    if (slug == null) return;
    project = await api!.project(slug!);
    job = project!['job'] as Json?;
    notifyListeners();
  }

  /// The script editor registers these, so nothing changes the script over the top of unsaved typing.
  bool Function()? hasEdits;
  Future<bool> Function()? saveEdits;

  /// Save anything typed but not saved. Throws when it can't be saved, so the caller stops.
  Future<void> flushEdits() async {
    if ((hasEdits?.call() ?? false) && !await saveEdits!()) throw ApiException('Save or discard your script edits first.');
  }

  /// A scene another screen asked the script editor to show.
  String? focusScene;
  void showScene(String id) {
    focusScene = id;
    notifyListeners();
  }

  /// Start a pipeline job and follow it until it ends.
  Future<void> run(String stage, {bool force = false, bool confirm = false, int? n, int? a, int? b, String? quality}) async {
    await flushEdits();
    job = await api!.run(slug!, stage, force: force, confirm: confirm, n: n, a: a, b: b, quality: quality);
    notifyListeners();
    _startPolling();
  }

  /// Draw one scene again (its open comments are applied) and follow the job.
  Future<void> redraw(String scene, {bool fresh = false, bool confirm = false}) async {
    await flushEdits();
    job = await api!.redrawPicture(slug!, scene, fresh: fresh, confirm: confirm);
    notifyListeners();
    _startPolling();
  }

  /// Cancel the currently running job for the open project.
  Future<void> cancelJob() async {
    if (slug == null || api == null) return;
    final j = await api!.cancelJob(slug!);
    job = j;
    _poll?.cancel();
    _homePoll?.cancel();
    _homePoll = null;
    _dismissedJobIds.clear();
    notifyListeners();
    await reload();
  }

  bool _polling = false;

  /// While something is being made, take what already exists, so the preview fills in as it goes.
  /// The script being edited is never replaced under the person's hands.
  Future<void> _peek() async {
    final at = slug;
    try {
      final next = await api!.project(at!);
      if (slug != at || project == null) return;
      project = {
        ...project!,
        for (final k in const ['frames', 'assets', 'timing', 'pictures', 'videoGuides', 'plan', 'hasVideo', 'upToDate']) if (next.containsKey(k)) k: next[k],
        if (project!['script'] == null) 'script': next['script'],
      };
      notifyListeners();
    } on ApiException {
      // the next look will do
    }
  }

  void _startPolling() {
    _poll?.cancel();
    _polling = false;
    var fails = 0, ticks = 0;
    _poll = Timer.periodic(const Duration(milliseconds: 1200), (t) async {
      if (_polling) return; // in-flight guard — skip overlapping tick
      _polling = true;
      try {
        final j = await api!.job(slug!);
        fails = 0;
        job = j;
        notifyListeners();
        if (j != null && j['state'] == 'running' && ++ticks % 4 == 0) await _peek();
        if (j == null || j['state'] != 'running') {
          t.cancel();
          mediaVersion++;
          try { await reload(); } catch (_) {}
          try { await refreshProjects(); } catch (_) {}
          if (j != null && j['state'] == 'error' && job == null) {
            job = j;
            notifyListeners();
          }
        }
      } catch (_) {
        fails++;
        if (fails >= 8) {
          t.cancel();
          job = {
            ...?job,
            'state': 'error',
            'error': isSaas ? 'We lost the connection. Your video is still being made. Check your internet, then open this video again.' : 'Lost connection to studio server while polling job.',
          };
          notifyListeners();
        }
      } finally {
        _polling = false;
      }
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _homePoll?.cancel();
    unawaited(_engine.stop());
    super.dispose();
  }
}
