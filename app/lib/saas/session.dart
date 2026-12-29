import 'dart:async';
import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:url_launcher/url_launcher.dart';
import '../api.dart';
import 'saas_api.dart';

/// Who is signed in to the hosted service, and the service's public content.
class SaasSession {
  SaasSession(this.api, {required this.onSignedIn});
  final SaasApi api;
  final Future<void> Function(Json session) onSignedIn;
  /// The address the page was opened with, read before the app's own navigation can rewrite it.
  final Uri _opened = Uri.base;

  Json content = {};
  String? token;
  String? error;
  StreamSubscription<Uri>? _links;

  /// The plan, AI, topic or look chosen on the website before signing in. Read once, after they are in.
  Future<Map<String, String>?> takeWantedPlan() async {
    final p = await SharedPreferences.getInstance();
    final want = p.getString('saas.want');
    await p.remove('saas.want');
    return want == null ? null : Uri.splitQueryString(want);
  }

  /// Read what the visitor chose on the website without clearing it yet (for the sign-up screen).
  Future<Map<String, String>?> peekWanted() async {
    final p = await SharedPreferences.getInstance();
    final want = p.getString('saas.want');
    return want == null ? null : Uri.splitQueryString(want);
  }

  static const _androidReturn = 'sharkshorts://auth';

  /// Restores the saved session, and finishes a Google sign-in if the browser just came back from one.
  Future<Json?> restore() async {
    final p = await SharedPreferences.getInstance();
    try {
      content = await api.content();
    } on ApiException catch (e) {
      error = e.message;
    }
    final q = _opened.queryParameters;
    final hasIntent = q['plan'] != null || q['ai'] == 'own' || (q['topic']?.trim().isNotEmpty ?? false) || (q['style']?.trim().isNotEmpty ?? false) || (q['format']?.trim().isNotEmpty ?? false);
    if (hasIntent) await p.setString('saas.want', _opened.query); // kept through Google sign-in and email check
    if (kIsWeb) {
      final back = Uri.splitQueryString(_opened.fragment.replaceFirst(RegExp(r'^/'), ''))['code'];
      if (back != null && await _finish(back)) return null;
    } else {
      try {
        _links = AppLinks().uriLinkStream.listen((u) {
          final code = u.toString().startsWith(_androidReturn) ? u.queryParameters['code'] : null;
          if (code != null) _finish(code);
        });
      } catch (_) {
        // no link support on this platform: email sign-in still works
      }
    }
    final saved = p.getString('saas.token'), media = p.getString('saas.media');
    if (saved == null || media == null) return null;
    token = saved;
    return {'token': saved, 'mediaKey': media};
  }

  Future<bool> _finish(String code) async {
    final p = await SharedPreferences.getInstance();
    final verifier = p.getString('saas.verifier');
    if (verifier == null) return false;
    await p.remove('saas.verifier');
    try {
      await accept(await api.exchange(code, verifier));
      return true;
    } on ApiException catch (e) {
      error = e.message;
      return false;
    }
  }

  Future<void> accept(Json session) async {
    token = '${session['token']}';
    error = null;
    final p = await SharedPreferences.getInstance();
    await p.setString('saas.token', token!);
    await p.setString('saas.media', '${session['mediaKey']}');
    await onSignedIn(session);
  }

  Future<void> google() async {
    final (verifier, challenge) = SaasApi.newChallenge();
    final p = await SharedPreferences.getInstance();
    await p.setString('saas.verifier', verifier);
    final returnTo = kIsWeb ? Uri.base.replace(fragment: '', query: '').toString().replaceAll(RegExp(r'[?#]+$'), '') : _androidReturn;
    // Same tab on the web, so the page that started the sign-in is the one that finishes it.
    await launchUrl(api.googleStart(challenge, returnTo), mode: LaunchMode.externalApplication, webOnlyWindowName: '_self');
  }

  Future<void> forget({bool tellServer = true}) async {
    final t = token;
    token = null;
    final p = await SharedPreferences.getInstance();
    await p.remove('saas.token');
    await p.remove('saas.media');
    if (tellServer && t != null) {
      try {
        await api.logout(t);
      } on ApiException {
        // the session expires on its own
      }
    }
  }

  void dispose() => _links?.cancel();
}
