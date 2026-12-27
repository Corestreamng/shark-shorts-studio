#!/usr/bin/env bash
# Build the hosted-service app.
#   scripts/build-saas.sh https://shorts.example.com           web, copied into saas/public/app
#   scripts/build-saas.sh https://shorts.example.com android   signed app bundle for the Play Store
set -euo pipefail
API="${1:?usage: build-saas.sh https://your-domain [web|android]}"
API="${API%/}"
case "$API" in https://*) ;; *) echo "The service address must start with https://" >&2; exit 1 ;; esac
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/app"
if [ "${2:-web}" = android ]; then
  [ -f android/key.properties ] || { echo "android/key.properties is missing: the Play Store needs a release signing key (see docs/ANDROID.md)." >&2; exit 1; }
  SHARK_SAAS=1 flutter build appbundle --release --dart-define=SAAS_API="$API"
else
  BASE="/$(printf '%s' "$API" | sed -E 's#^https://[^/]+/?##')"
  BASE="${BASE%/}/app/"
  flutter build web --release --base-href "$BASE" --dart-define=SAAS_API="$API"
  rm -rf "$ROOT/saas/public/app"
  cp -r build/web "$ROOT/saas/public/app"
  echo "Copied to saas/public/app"
fi
