#!/bin/bash
# Packs a running installation for moving to another server:  bash saas/move-export.sh [folder for the file]
#   default    a rehearsal: the service keeps running, what happens afterwards is not in the file
#   --final    pauses the service first and leaves it paused, so nothing is lost. To cancel: rm saas/storage/maintenance
# The file holds customer data and all keys. Keep it private and delete it after the move.
set -euo pipefail
SAAS=$(cd "$(dirname "$0")" && pwd)
final=0; out=$HOME
for a in "$@"; do [ "$a" = --final ] && final=1 || out=$a; done
PHP=${PHP:-php}
CONF=${ENV_DIR:-$SAAS}
STORAGE=$("$PHP" -r 'require $argv[1]."/vendor/autoload.php"; App\Env::load($argv[1]); echo App\Env::storage();' "$SAAS")
file="$out/studio-move-$(date -u +%Y%m%d-%H%M%S).tar"
work=$(mktemp -d "$STORAGE/tmp/move.XXXXXX"); trap 'rm -rf "$work"' EXIT
umask 077
if [ $final = 1 ]; then
  touch "$STORAGE/maintenance"
  echo "The service is paused. Waiting for the video being made, if any..."
  exec 8> "$STORAGE/worker-0.lock"; flock -w 1500 8
fi
"$PHP" "$SAAS/bin/backup.php" "$work/db.sql.gz" > "$work/rows.json"
cp "$CONF/.env" "$work/settings.env"
(cd "$STORAGE/users" && find . -type f ! -path './0/*' -print0 | sort -z | xargs -0 -r sha256sum) > "$work/files.sha256"
tar -cf "$file" -C "$work" db.sql.gz rows.json settings.env files.sha256 -C "$STORAGE" --exclude=users/0 users
sha256sum "$file" | cut -d' ' -f1 > "$file.sha256"
echo "$file ($(du -h "$file" | cut -f1), $(wc -l < "$work/files.sha256") customer files)"
echo "Copy both files to the new server, for example:  scp $file $file.sha256 you@new-server:"
echo "Set the same APP_KEY there first. It is in this installation's .env."
