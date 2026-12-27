#!/bin/bash
# CI only: runs inside a bare AlmaLinux 8 container that has the limits of our shared hosting (see ci.yml).
# Uses the same profile, Chrome setup and engine settings as the real server.
set -euo pipefail
dnf install -y -q epel-release >/dev/null
dnf module enable -y -q php:8.2 >/dev/null
dnf install -y -q git tar xz unzip which findutils util-linux python3.11 procps-ng php-cli php-mbstring fontconfig >/dev/null
mkdir -p /root/work /root/bin && cd /root
curl -fsSL https://nodejs.org/dist/v24.14.1/node-v24.14.1-linux-x64.tar.xz | tar -xJ && export PATH="/root/node-v24.14.1-linux-x64/bin:/root/bin:$PATH"
curl -fsSL https://github.com/Corestreamng/shark-shorts-studio/releases/download/build-deps/ffmpeg-2026-12-13-linux64-gpl.tar.xz | tar -xJ && ln -s "$(find /root -name ffmpeg -type f | head -1)" "$(find /root -name ffprobe -type f | head -1)" /root/bin/
git config --global --add safe.directory '*'
git clone -q /src studio && cd studio
export TMPDIR=/root/work EXPLAINER_ROOT=/root/explainer SHARK_SHORTS_STUDIO_DATA=/root/data HOME=/root
npm ci --no-audit --no-fund >/dev/null && npm run explainer:setup >/dev/null
bash saas/setup-chrome.sh || { echo "setup-chrome.sh failed"; exit 1; }
[ -x "$HOME/chrome-headless" ] || { echo "no Chrome after setup-chrome.sh"; exit 1; }
set -a; . saas/profiles/cpanel.env; set +a
export HYPERFRAMES_BROWSER_PATH="$HOME/chrome-headless" STUDIO_LLM=mock STUDIO_TTS=silent STUDIO_IMAGE=placeholder STUDIO_RENDER_WORKERS=$RENDER_WORKERS STUDIO_RENDER_ON_DISK=$RENDER_ON_DISK UV_THREADPOOL_SIZE=2
for look in prism-vector-cosmos anatomy-cache-layers; do
  node --v8-pool-size=1 src/cli.ts new howto "How to descale a kettle $look" --style "$look"
  slug=$(ls -t projects | grep -v gitkeep | head -1)
  # On CPU_CORES cores, as saas/src/Engine.php does: programs choose their number of threads from this.
  timeout 1200 taskset -c "0-$((CPU_CORES - 1))" node --v8-pool-size=1 src/job.ts "{\"slug\":\"$slug\",\"stage\":\"build\",\"quality\":\"draft\"}" || [ $? = 2 ]
  [ "$(stat -c %s "projects/$slug/out/$slug.mp4")" -gt 50000 ] && echo "ok: $look"
done
