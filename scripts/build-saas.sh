#!/usr/bin/env bash
# Build the hosted-service app.
#   scripts/build-saas.sh https://shorts.example.com           web, copied into saas/public/app
#   scripts/build-saas.sh https://shorts.example.com android   signed app bundle (.aab) for the Play Store
#   scripts/build-saas.sh https://shorts.example.com apk       signed APK for direct download / GitHub Releases
set -euo pipefail
API="${1:?usage: build-saas.sh https://your-domain [web|android|apk]}"
API="${API%/}"
case "$API" in https://*) ;; *) echo "The service address must start with https://" >&2; exit 1 ;; esac
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/app"
# Hosted (SaaS) builds stream style preview videos from the server, so leave the 26 MB MP4 pack out.
PUBSPEC_BAK="$(mktemp)"
cp pubspec.yaml "$PUBSPEC_BAK"
trap 'cp "$PUBSPEC_BAK" pubspec.yaml; rm -f "$PUBSPEC_BAK"' EXIT
sed -i '/- assets\/previews\//d' pubspec.yaml
MODE="${2:-web}"
if [ "$MODE" = android ]; then
  [ -f android/key.properties ] || { echo "android/key.properties is missing: the Play Store needs a release signing key (see docs/ANDROID.md)." >&2; exit 1; }
  SHARK_SAAS=1 flutter build appbundle --release --dart-define=SAAS_API="$API"
elif [ "$MODE" = apk ]; then
  [ -f android/key.properties ] || { echo "android/key.properties is missing: the signed APK needs a release signing key (see docs/ANDROID.md)." >&2; exit 1; }
  SHARK_SAAS=1 flutter build apk --release --split-per-abi --target-platform=android-arm,android-arm64 --dart-define=SAAS_API="$API"
else
  BASE="/$(printf '%s' "$API" | sed -E 's#^https://[^/]+/?##')"
  BASE="${BASE%/}/app/"
  flutter build web --release --base-href "$BASE" --dart-define=SAAS_API="$API"
  rm -rf "$ROOT/saas/public/app"
  cp -r build/web "$ROOT/saas/public/app"
  echo "Copied to saas/public/app"
fi
