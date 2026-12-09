#!/usr/bin/env bash
# Build macOS .dmg installer from a staged bundle produced by scripts/bundle.ts.
# Usage: bash scripts/package-macos.sh <bundleDir> <outDir> <version> [arm64|x64]
set -euo pipefail

BUNDLE="$(cd "$1" && pwd)"
test -x "$BUNDLE/Shark Shorts Studio.app/Contents/Resources/engine/runtime/node/bin/node" || { echo "Bundled engine runtime missing in $BUNDLE"; exit 1; }
OUT="$(mkdir -p "$2" && cd "$2" && pwd)"
VERSION="${3:-0.1.1}"
ARCH="${4:-arm64}"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cp -R "$BUNDLE/Shark Shorts Studio.app" "$WORK/Shark Shorts Studio.app"
ln -s /Applications "$WORK/Applications"

DMG="$OUT/shark-shorts-studio-macos-$ARCH.dmg"
rm -f "$DMG"
hdiutil create -volname "Shark Shorts Studio" -srcfolder "$WORK" -ov -format UDZO "$DMG"
echo "✓ $DMG"
