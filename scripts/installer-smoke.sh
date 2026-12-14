#!/usr/bin/env bash
# Proves an INSTALLED app works using only its own bundled tools.
#   bash scripts/installer-smoke.sh <path-to-shark-shorts-studio-cli> <path-to-bundled-ffprobe> [isolated PATH]
# The CLI runs under `env -i` with a PATH that has no node, ffmpeg or ffprobe, so any dependency on the
# machine's own tools fails loudly. It then renders a real 1080x1920 video (offline stand-in script, silent voice).
set -euo pipefail
CLI="$1"; FFPROBE="$2"; SAFE_PATH="${3:-/usr/bin:/bin}"

for t in node ffmpeg ffprobe; do
  if PATH="$SAFE_PATH" command -v "$t" >/dev/null 2>&1; then
    echo "::error::'$t' is visible on the isolated PATH ($SAFE_PATH), so this test would not prove isolation"; exit 1
  fi
done

run() { env -i HOME="$HOME" PATH="$SAFE_PATH" LANG=C.UTF-8 STUDIO_LLM=mock STUDIO_TTS=silent STUDIO_IMAGE=placeholder "$CLI" "$@"; }

echo "== doctor"
out="$(run doctor 2>&1 || true)"; echo "$out"
echo "$out" | grep -q "✓ ffmpeg" || { echo "::error::bundled ffmpeg not found by the installed app"; exit 1; }
echo "$out" | grep -q "✓ HyperFrames renderer" || { echo "::error::bundled renderer not found by the installed app"; exit 1; }

slug="$(run new howto "installer smoke test" | awk '/^created/{print $2}')"
test -n "$slug" || { echo "::error::could not create a project"; exit 1; }
for stage in script voice visuals compose render; do echo "== $stage"; run "$stage" "$slug"; done

mp4="$(find "$HOME" -path "*projects/$slug/out/$slug.mp4" 2>/dev/null | head -1)"
test -f "$mp4" || { echo "::error::no video was rendered"; exit 1; }
info="$("$FFPROBE" -v error -show_entries stream=codec_type,width,height:format=duration -of csv=p=0 "$mp4")"
echo "$info"
echo "$info" | grep -q "1080,1920" || { echo "::error::wrong video resolution"; exit 1; }
echo "$info" | grep -q "audio" || { echo "::error::video has no audio stream"; exit 1; }
echo "INSTALLER SMOKE OK: $(basename "$mp4") rendered with bundled tools only"
