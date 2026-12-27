#!/bin/bash
# First install on a CloudLinux cPanel account (later versions: saas/update.sh). Run from anywhere:  bash ~/shorts-studio/saas/install.sh
# Safe to run again: it never overwrites saas/.env.
set -euo pipefail
SAAS="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(dirname "$SAAS")"
URL="${APP_URL:-}"
step() { printf '\n== %s\n' "$*"; }
case "$ROOT/" in */public_html/*|"$HOME"/*.*.*/*) echo "Install outside the web folder, for example ~/shorts-studio (this is $ROOT)."; exit 1 ;; esac

NODE_DIR=""
for d in /opt/alt/alt-nodejs24/root/usr/bin /opt/alt/alt-nodejs22/root/usr/bin "$(dirname "$(command -v node 2>/dev/null || echo /none/node)")"; do
  [ -x "$d/node" ] && "$d/node" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' && { NODE_DIR=$d; break; }
done
[ -n "$NODE_DIR" ] || { echo "Node 22.19 or newer was not found."; exit 1; }
export PATH="$NODE_DIR:$PATH"
[ -d /opt/alt/python311/bin ] && export PATH="/opt/alt/python311/bin:$PATH"
STORAGE="$SAAS/storage"
mkdir -p "$STORAGE/engine-data"
chmod 700 "$STORAGE"

step "Node packages";  (cd "$ROOT" && npm ci --include=dev --no-audit --no-fund)
step "PHP packages";   (cd "$SAAS" && composer install --no-dev --no-interaction)

if [ ! -f "$SAAS/.env" ]; then
  [[ "$URL" == https://* ]] || { echo "Say which address it will have:  APP_URL=https://shorts.example.com bash $0"; exit 1; }
  step "Creating saas/.env"
  KEY=$(php -r 'echo base64_encode(random_bytes(32));')
  CHROME=""; [ -x "$HOME/chrome-headless" ] && CHROME="$HOME/chrome-headless"
  set_value() { sed -i "s|^$1=.*|$1=$2|" "$SAAS/.env"; }
  (umask 077; cp "$SAAS/.env.example" "$SAAS/.env")
  set_value APP_URL "$URL"
  set_value APP_KEY "$KEY"
  set_value APP_RETURN_URLS "$URL/app/,sharkshorts://auth"
  set_value NODE_BIN "$NODE_DIR/node"
  set_value ENGINE_DIR "$ROOT"
  set_value STORAGE_PATH "$STORAGE"
  set_value EXPLAINER_ROOT "$STORAGE/engine-data/explainer-video"
  set_value CHROME_PATH "$CHROME"
  chmod 600 "$SAAS/.env"
fi

step "Extra looks (needed)"
[ -d "$STORAGE/engine-data/explainer-video/core" ] || (cd "$ROOT" && EXPLAINER_ROOT="$STORAGE/engine-data/explainer-video" node scripts/explainer-setup.ts)
step "Local voice"
bash "$SAAS/setup-voice.sh" || echo "The voice did not install; videos will be silent until it does. The lines above say why."

step "Database"
if grep -q '^DB_NAME=.\+' "$SAAS/.env"; then
  php "$SAAS/bin/migrate.php"
else
  echo "Fill in DB_NAME, DB_USER, DB_PASS, MAIL_* and ALLOWED_EMAILS in $SAAS/.env, then run this again."
fi

step "Cron job (cPanel > Cron Jobs, every minute)"
echo "$(command -v php) $SAAS/bin/worker.php >> $STORAGE/worker.log 2>&1"
echo "Web folder for the subdomain: $SAAS/public"
