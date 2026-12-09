/// No-op local engine stub for web/non-desktop builds.
class LocalEngine {
  String? get lastError => null;
  bool get managed => false;
  bool get available => false;
  Future<({String url, String token})?> start() async => null;
  Future<void> stop() async {}
}
