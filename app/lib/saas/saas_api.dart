import 'dart:convert';
import 'dart:math';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;
import '../api.dart';

/// Address of the hosted service. A build with it set is the SaaS app; without it, the self-host app.
///   flutter build web --dart-define=SAAS_API=https://shorts.example.com
const saasApiUrl = String.fromEnvironment('SAAS_API');

/// The account side of the hosted service (saas/ in the repository). Projects use the same [Api] as self-host.
class SaasApi {
  SaasApi(String base, {this.client}) : base = base.replaceAll(RegExp(r'/+$'), '');
  final String base;
  final http.Client? client;

  Future<Json> _send(String method, String path, {Json? body, String? token}) async {
    final req = http.Request(method, Uri.parse('$base$path'));
    req.headers['Content-Type'] = 'application/json';
    if (token != null) req.headers['Authorization'] = 'Bearer $token';
    if (body != null) req.body = jsonEncode(body);
    final http.Response res;
    try {
      res = await http.Response.fromStream(await (client ?? http.Client()).send(req).timeout(const Duration(seconds: 60)));
    } catch (_) {
      throw ApiException("We can't reach the service. Check your internet connection and try again.");
    }
    dynamic data;
    try {
      data = jsonDecode(utf8.decode(res.bodyBytes)); // always UTF-8, whatever the headers say (₦)
    } catch (_) {
      data = null;
    }
    if (res.statusCode >= 400 || data is! Map) {
      throw ApiException(data is Map && data['error'] != null ? '${data['error']}' : 'Something went wrong. Please try again.', res.statusCode, data is Map ? data.cast<String, dynamic>() : null);
    }
    return data.cast<String, dynamic>();
  }

  Future<Json> content() => _send('GET', '/content');
  Future<Json> register(String name, String email, String password) => _send('POST', '/auth/register', body: {'name': name, 'email': email, 'password': password});
  Future<Json> login(String email, String password) => _send('POST', '/auth/login', body: {'email': email, 'password': password});
  Future<Json> forgot(String email) => _send('POST', '/auth/forgot', body: {'email': email});
  Future<Json> exchange(String code, String verifier) => _send('POST', '/auth/exchange', body: {'code': code, 'verifier': verifier});
  Future<void> logout(String token) => _send('POST', '/auth/logout', token: token);
  Future<Json> account(String token) => _send('GET', '/account', token: token);
  Future<Json> saveAi(String token, {required String mode, String? provider, String? apiKey, String? model}) =>
      _send('PUT', '/account/ai', token: token, body: {'mode': mode, 'provider': ?provider, 'apiKey': ?apiKey, 'model': ?model});
  Future<void> deleteAccount(String token) => _send('DELETE', '/account', token: token);
  Future<Json> plans() => _send('GET', '/plans');
  /// Answers with an address to pay at, or with `done` when no payment is needed.
  Future<Json> checkout(String token, Json what) => _send('POST', '/billing/checkout', token: token, body: what);
  Future<Json> cancelPlan(String token) => _send('POST', '/billing/cancel', token: token);
  Future<Json> resumePlan(String token) => _send('POST', '/billing/resume', token: token);
  Future<void> support(String token, String slug, String text, String app) => _send('POST', '/support', token: token, body: {'slug': slug, 'text': text, 'app': app});
  Future<void> report(String token, String slug, String text) => _send('POST', '/report', token: token, body: {'slug': slug, 'text': text});

  /// A random secret the app keeps, and the hash of it the browser carries: only this app can finish the sign-in.
  static (String, String) newChallenge() {
    final r = Random.secure();
    final verifier = base64Url.encode(List<int>.generate(32, (_) => r.nextInt(256))).replaceAll('=', '');
    final challenge = base64Url.encode(sha256.convert(utf8.encode(verifier)).bytes).replaceAll('=', '');
    return (verifier, challenge);
  }

  Uri googleStart(String challenge, String returnTo) => Uri.parse('$base/auth/google/start').replace(queryParameters: {'challenge': challenge, 'return': returnTo});
}
