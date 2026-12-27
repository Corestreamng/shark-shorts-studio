import 'dart:js_interop';

@JS('window.open')
external void _windowOpen(JSString url, JSString target);

void enableInAppVideo() {}

bool get desktopVideoUnsupported => false;

Future<void> openDesktopVideo(String url) async {
  _windowOpen(url.toJS, '_blank'.toJS);
}

Future<void> openDesktopVideoAsset(String asset) async {
  _windowOpen(asset.toJS, '_blank'.toJS);
}

Future<bool> openExternalUrl(String url) async {
  try {
    _windowOpen(url.toJS, '_blank'.toJS);
    return true;
  } catch (_) {
    return false;
  }
}
