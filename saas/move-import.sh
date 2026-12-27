#!/bin/bash
# Puts a file made by move-export.sh into this installation, and checks that everything arrived.
#   Docker:  docker compose cp studio-move-X.tar web:/data/ && docker compose exec web bash saas/move-import.sh /data/studio-move-X.tar
#   Files:   bash saas/move-import.sh studio-move-X.tar
# REPLACES the database here. It refuses when customers already exist, unless you add --replace.
set -euo pipefail
SAAS=$(cd "$(dirname "$0")" && pwd)
file=${1:?which file?}; replace=${2:-}
PHP=${PHP:-php}
run() { if [ "$(id -u)" = 0 ] && command -v gosu >/dev/null; then gosu www-data "$@"; else "$@"; fi; }
stop() { echo "$*" >&2; exit 1; }
if [ -f "$file.sha256" ]; then [ "$(cat "$file.sha256")" = "$(sha256sum "$file" | cut -d' ' -f1)" ] || stop "The file was damaged on the way. Copy it again."; fi
php_here() { run "$PHP" -r 'require $argv[1]."/vendor/autoload.php"; App\Env::load($argv[1]); '"$1" "$SAAS" "${@:2}"; }
STORAGE=$(php_here 'echo App\Env::storage();')
[ "$(php_here 'try { echo (int) App\Db::value("SELECT COUNT(*) FROM users"); } catch (Throwable) { echo 0; }')" = 0 ] || [ "$replace" = --replace ] || stop "There are customers here already. Add --replace to delete them and use the file instead."
work=$(run mktemp -d "$STORAGE/move.XXXXXX"); trap 'rm -rf "$work"' EXIT
tar -xf "$file" -C "$work" --no-same-owner
[ "$(id -u)" != 0 ] || chown -R www-data:www-data "$work"
old=$(sed -n 's/^APP_KEY=//p' "$work/settings.env" | tr -d '"'"'"' \r')
[ "$old" = "$(php_here 'echo App\Env::get("APP_KEY");')" ] || stop "APP_KEY here is not the one from the old server, so saved keys could not be read. Set it to the old value (it is in the old .env), restart, and run this again."
run touch "$STORAGE/maintenance"
run "$PHP" "$SAAS/bin/restore.php" "$work/db.sql.gz" --replace-everything > "$work/rows-here.json"
php_here '$a = json_decode(file_get_contents($argv[2]), true)["rows"]; $b = json_decode(file_get_contents($argv[3]), true)["rows"]; ksort($a); ksort($b); if ($a != $b) { echo "Rows differ: ", json_encode(array_diff_assoc($a, $b)), "\n"; exit(1); } echo "  ok    ", array_sum($a), " rows in ", count($a), " tables\n";' "$work/rows.json" "$work/rows-here.json" || stop "The database did not arrive whole. The service here stays paused."
run cp -a "$work/users/." "$STORAGE/users/" 2>/dev/null || { run mkdir -p "$STORAGE/users"; run cp -a "$work/users/." "$STORAGE/users/"; }
(cd "$STORAGE/users" && sha256sum --quiet -c "$work/files.sha256") || stop "Some customer files are missing. The service here stays paused."
echo "  ok    $(wc -l < "$work/files.sha256") customer files"
run "$PHP" "$SAAS/bin/migrate.php"
# Work that was running on the old server will not finish here.
php_here 'App\Db::run("UPDATE jobs SET state = \"error\", error = \"The service moved while this was being made. Start it again.\", ended_at = UTC_TIMESTAMP() WHERE state = \"running\""); App\Settings::set("worker_seen", "");'
run "$PHP" "$SAAS/bin/health.php" || stop "Fix the line marked WRONG. The service here stays paused."
rm -f "$STORAGE/maintenance"
echo "Everything arrived. Open the new address, sign in, and only then point the domain here."
