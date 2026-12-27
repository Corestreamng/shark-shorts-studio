/// The app's own version. test/saas_test.dart keeps it equal to pubspec.yaml.
const appVersion = '0.6.1';

/// Whether this app is older than [oldest] ("1.4.0"). An empty or odd value never locks anyone out.
bool isOlderThan(String oldest, [String mine = appVersion]) {
  List<int>? parts(String v) {
    final n = v.trim().split('+').first.split('.').map(int.tryParse).toList();
    return n.contains(null) ? null : n.cast<int>();
  }

  final a = parts(mine), b = parts(oldest);
  if (a == null || b == null) return false;
  for (var i = 0; i < 3; i++) {
    final x = i < a.length ? a[i] : 0, y = i < b.length ? b[i] : 0;
    if (x != y) return x < y;
  }
  return false;
}
