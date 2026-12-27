#!/bin/bash
# Updates the hosted service on cPanel:  bash ~/update.sh ~/shorts-studio-0.5.0-cpanel.tar.gz
# Copies the database and code first, and puts both back by itself if anything goes wrong.
# Never touches saas/.env, saas/storage (customer files) or your cron job.
#   STUDIO_DIR=...   where the service is installed (default ~/shorts-studio)
#   --rollback       go back to the version before the last update
#   --untested       accept a package made with --pack-only
set -uo pipefail

step() { printf '\n== %s\n' "$*"; }
die() { printf '\n%s\n' "$*" >&2; exit 1; }

find_tools() {
  local d v
  NODE_DIR=$(sed -n 's/^NODE_BIN="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$DIR/saas/.env" | head -1); NODE_DIR=$(dirname "${NODE_DIR:-/none/node}")
  for d in "$NODE_DIR" /opt/alt/alt-nodejs24/root/usr/bin /opt/alt/alt-nodejs22/root/usr/bin; do [ -x "$d/node" ] && { export PATH="$d:$PATH"; break; }; done
  [ -d /opt/alt/python311/bin ] && export PATH="/opt/alt/python311/bin:$PATH"
  PHP=${PHP:-$(command -v php)} || die "php was not found."
  v=$("$PHP" -r 'echo PHP_VERSION_ID >= 80100 ? "ok" : PHP_VERSION;'); [ "$v" = ok ] || die "PHP 8.1 or newer is needed on the command line (this is $v). Set PHP=/path/to/php."
  command -v node >/dev/null || die "Node was not found."
}

# Settings come from the installed .env, code from the folder given.
php_in() { local where=$1; shift; ENV_DIR="$DIR/saas" "$PHP" "$where/saas/bin/$1" "${@:2}"; }

release_field() { "$PHP" -r '$r=json_decode((string)@file_get_contents($argv[1]),true); echo is_bool($r[$argv[2]]??null)?($r[$argv[2]]?"yes":"no"):($r[$argv[2]]??"");' "$1" "$2"; }

# Waits for the video being made to finish, then keeps the worker from starting another.
stop_worker() {
  touch "$STORAGE/maintenance"
  exec 8> "$STORAGE/worker-0.lock"; exec 9> "$STORAGE/worker.lock"
  if ! flock -n 8 || ! flock -n 9; then
    echo "Waiting for the worker to finish (a minute, or longer if a video is being made)..."
    flock -w 1500 8 && flock -w 1500 9 || { rm -f "$STORAGE/maintenance"; die "It is still going. Nothing was changed. Try again later."; }
  fi
}
start_worker() { rm -f "$STORAGE/maintenance"; exec 8>&-; exec 9>&-; }

# Puts the code, packages and database of backup $1 back.
put_back() {
  local b=$1 rc=0 f
  step "Putting the earlier version back"
  # Files that came with the newer version and did not exist before.
  if [ -f "$b/MANIFEST" ] && [ -f "$DIR/saas/MANIFEST" ]; then
    comm -13 <(sort "$b/MANIFEST") <(sort "$DIR/saas/MANIFEST") | while IFS= read -r f; do safe_path "$f" && rm -f "$DIR/$f"; done
  fi
  tar -xzf "$b/code.tar.gz" -C "$DIR" || rc=1
  if [ -e "$b/node_modules" ]; then rm -rf "$DIR/node_modules" && mv "$b/node_modules" "$DIR/node_modules" || rc=1; fi
  if [ -f "$b/db-changed" ]; then php_in "$b/tools" restore.php "$b/db.sql.gz" --replace-everything > /dev/null || rc=1; fi
  return $rc
}

safe_path() { case "/$1/" in */../*|*/storage/*|*/.env/*) return 1 ;; //*) return 1 ;; esac; }

online_version() {
  local base; base=$("$PHP" -r 'require $argv[1]."/saas/vendor/autoload.php"; App\Env::load($argv[1]."/saas"); echo rtrim(App\Env::get("APP_URL"),"/");' "$DIR")
  curl -fsS -m 15 "$base/health" 2>/dev/null | "$PHP" -r '$j=json_decode(stream_get_contents(STDIN),true); echo $j["version"]??"";'
}

rollback_last() {
  local b; b=$(ls -1d "$BACKUPS"/20* 2>/dev/null | tail -1)
  [ -n "$b" ] && [ -f "$b/db.sql.gz" ] || die "There is no earlier version to go back to."
  echo "This puts back the version and the DATABASE from $(basename "$b") (UTC)."
  echo "Sign-ups, payments and projects made since then are lost from the database."
  if [ "${YES:-}" != 1 ]; then read -r -p "Type  go back  to continue: " a; [ "$a" = "go back" ] || die "Nothing was changed."; fi
  stop_worker
  php_in "$DIR" backup.php "$BACKUPS/before-rollback-$(date -u +%Y%m%d-%H%M%S).sql.gz" > /dev/null || { start_worker; die "The database could not be copied. Nothing was changed."; }
  touch "$b/db-changed"
  put_back "$b"; local rc=$?
  start_worker
  [ $rc = 0 ] || die "Something could not be put back. The copies are in $b."
  rm -rf "$b"
  echo; echo "Back on version $(online_version)."
}

main() {
  DIR=${STUDIO_DIR:-$HOME/shorts-studio}
  [ -f "$DIR/saas/.env" ] || die "No installation in $DIR. For a first install use saas/install.sh, or set STUDIO_DIR."
  find_tools
  STORAGE=$(ENV_DIR="$DIR/saas" "$PHP" -r 'require $argv[1]."/saas/vendor/autoload.php"; App\Env::load($argv[1]."/saas"); echo App\Env::storage();' "$DIR") || die "The installed settings cannot be read."
  BACKUPS="$STORAGE/backups/updates"
  mkdir -p "$BACKUPS"; chmod 700 "$STORAGE/backups" "$BACKUPS"
  exec 7> "$STORAGE/update.lock"; flock -n 7 || die "Another update is running."

  local package="" untested=0 a
  for a in "$@"; do case "$a" in --rollback) rollback_last; exit 0 ;; --untested) untested=1 ;; *) package=$a ;; esac; done
  [ -f "$package" ] || die "Usage: bash update.sh shorts-studio-VERSION-cpanel.tar.gz"

  step "Checking the package"
  if [ -f "$package.sha256" ]; then
    [ "$(cut -d' ' -f1 "$package.sha256")" = "$(sha256sum "$package" | cut -d' ' -f1)" ] || die "The file was damaged on the way. Upload it again."
  fi
  local names; names=$(tar -tzf "$package" 2>/dev/null) || die "The file is not complete. Upload it again."
  # (here-strings: with pipefail, "echo | grep -q" can report no match after finding one)
  if grep -qE '^/|(^|/)\.\.(/|$)|(^|/)\.env$|^(\./)?saas/storage/' <<< "$names"; then die "This package tries to write where it should not. Nothing was changed."; fi
  grep -qx 'saas/RELEASE.json' <<< "$names" || die "This is not a release package."
  local work="$DIR/.update"; local new="$work/new"
  rm -rf "$work"; mkdir -p "$new" || die "Cannot write in $DIR."
  tar -xzf "$package" -C "$new" --no-same-owner || { rm -rf "$work"; die "The disk may be full. Nothing was changed."; }
  local from to
  to=$(release_field "$new/saas/RELEASE.json" version); from=$(release_field "$DIR/saas/RELEASE.json" version)
  [ "$(release_field "$new/saas/RELEASE.json" target)" = cpanel ] || { rm -rf "$work"; die "This package is not for cPanel."; }
  if [ "$(release_field "$new/saas/RELEASE.json" tested)" != yes ] && [ $untested = 0 ]; then rm -rf "$work"; die "This package skipped its tests. Make it again without --pack-only."; fi
  echo "From ${from:-an earlier version} to $to"

  # Everything slow happens before the service pauses.
  step "Packages"
  cp -a "$DIR/saas/vendor" "$new/saas/vendor" || { rm -rf "$work"; die "The disk may be full. Nothing was changed."; }
  if ! cmp -s "$DIR/saas/composer.lock" "$new/saas/composer.lock"; then
    (cd "$new/saas" && composer install --no-dev --no-interaction --quiet) || { rm -rf "$work"; die "The PHP packages did not install. Nothing was changed."; }
  fi
  local npm=0
  if [ ! -e "$DIR/node_modules" ] || ! cmp -s "$DIR/package-lock.json" "$new/package-lock.json"; then
    npm=1
    (cd "$new" && npm ci --include=dev --no-audit --no-fund) || { rm -rf "$work"; die "The Node packages did not install. Nothing was changed."; }
  fi
  echo "ready"

  step "Copying the database and code"
  stop_worker
  local b; b="$BACKUPS/$(date -u +%Y%m%d-%H%M%S)"
  mkdir -p "$b/tools/saas"
  local list=(); for a in package.json package-lock.json THIRD_PARTY_NOTICES.md src formats styles branding config/studio.json scripts app saas; do [ -e "$DIR/$a" ] && list+=("$a"); done
  [ -f "$DIR/saas/MANIFEST" ] && cp "$DIR/saas/MANIFEST" "$b/MANIFEST"
  # The restore program must not depend on the version being replaced.
  if ! php_in "$new" backup.php "$b/db.sql.gz" > "$b/rows.json" || ! tar -czf "$b/code.tar.gz" -C "$DIR" --exclude=saas/storage --exclude=saas/.env "${list[@]}" \
    || ! cp -a "$new/saas/src" "$new/saas/bin" "$new/saas/vendor" "$new/saas/profiles" "$b/tools/saas/"; then
    start_worker; rm -rf "$work" "$b"; die "The copy could not be made (is the disk full?). Nothing was changed."
  fi
  echo "$b"

  step "Installing $to"
  # From here on any failure, Ctrl+C included, puts the earlier version back.
  local done=0
  undo() { [ "$done" = 1 ] && return; done=1; trap - EXIT INT TERM HUP; if put_back "$b"; then start_worker; rm -rf "$work" "$b"; die "The update did not work, so the earlier version is back and running. The lines above say why."; else die "The update failed and could not be undone completely. The service is paused. The copies are in $b"; fi; }
  trap undo EXIT INT TERM HUP
  if [ $npm = 1 ]; then
    if [ -e "$DIR/node_modules" ]; then mv "$DIR/node_modules" "$b/node_modules" || exit 1; fi
    mv "$new/node_modules" "$DIR/node_modules" || exit 1
  fi
  cp -a "$new/." "$DIR/" || exit 1
  if [ -f "$b/MANIFEST" ]; then
    comm -23 <(sort "$b/MANIFEST") <(sort "$new/saas/MANIFEST") | while IFS= read -r a; do safe_path "$a" && rm -f "$DIR/$a"; done
  fi
  touch "$b/db-changed"
  php_in "$DIR" migrate.php || exit 1

  step "Checking"
  php_in "$DIR" health.php || exit 1
  local seen="" i
  for i in 1 2 3 4 5 6 7 8; do seen=$(online_version); [ "$seen" = "$to" ] && break; sleep 3; done # PHP may keep old code in memory for a few seconds
  if [ -n "$seen" ] && [ "$seen" != "$to" ]; then echo "The website still answers with version $seen."; exit 1; fi
  if [ -z "$seen" ]; then
    # Not reachable from the server itself on some hosts, so this alone does not undo the update.
    echo "The server cannot open its own address. Please open the website now and check that it works. To undo: bash $DIR/saas/update.sh --rollback"
  else echo "  ok    the website answers with version $seen"; fi
  done=1; trap - EXIT INT TERM HUP
  start_worker
  rm -rf "$work" "$b/node_modules"
  ls -1d "$BACKUPS"/20* | head -n -5 | while IFS= read -r a; do rm -rf "$a"; done
  echo; echo "Done. Version $to is running."
}
main "$@"
