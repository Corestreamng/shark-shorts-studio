#!/usr/bin/env bash
# saas/update.sh on a pretend cPanel account: a good update, a broken one, a damaged file, and going back.
set -uo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d); trap 'kill $(cat "$tmp/web.pid" 2>/dev/null) 2>/dev/null' EXIT
bad=0; ok() { if eval "$2"; then echo "  ok    $1"; else echo "  FAIL  $1"; bad=1; fi; }
real_home=$HOME
export HOME="$tmp/home" STUDIO_DIR="$tmp/home/shorts-studio" YES=1
mkdir -p "$STUDIO_DIR"
sql() { mysql --no-defaults -N -ut -ptestpass -h127.0.0.1 -P"$TEST_DB_PORT" "$TEST_DB_NAME" -e "$1" 2>/dev/null; }
pack() { (cd "$1" && node scripts/release.ts cpanel --pack-only --version "$2" --out "$tmp/dist") > "$tmp/pack.log" 2>&1 || { cat "$tmp/pack.log"; exit 1; }; }

pack "$root" 1.0.0
good="$tmp/dist/shorts-studio-1.0.0-cpanel.tar.gz"
ok "no secrets or tests in the package" "! tar -tzf $good | grep -E '(^|/)\.env$|key.properties|saas/tests/|saas/storage/|vendor/'"
# An installation from before releases existed: no MANIFEST, only the first migration.
tar -xzf "$good" -C "$STUDIO_DIR"
rm "$STUDIO_DIR/saas/RELEASE.json" "$STUDIO_DIR/saas/MANIFEST"
mkdir "$tmp/later"; find "$STUDIO_DIR/saas/migrations" -name '*.sql' ! -name '001_*' -exec mv {} "$tmp/later/" \;
cp -a "$root/saas/vendor" "$STUDIO_DIR/saas/vendor"; ln -s "$root/node_modules" "$STUDIO_DIR/node_modules"
cat > "$STUDIO_DIR/saas/.env" <<ENV
APP_URL=http://127.0.0.1:$TEST_PORT
APP_KEY=$(head -c32 /dev/urandom | base64)
DB_HOST=127.0.0.1
DB_PORT=$TEST_DB_PORT
DB_NAME=$TEST_DB_NAME
DB_USER=t
DB_PASS=testpass
MAIL_HOST=log
NODE_BIN=$(command -v node)
ENGINE_DIR=$STUDIO_DIR
STORAGE_PATH=$STUDIO_DIR/saas/storage
EXPLAINER_ROOT=${EXPLAINER_ROOT:-$real_home/.cache/doorlessai/explainer-video}
ENV
php "$STUDIO_DIR/saas/bin/migrate.php" > /dev/null
sql "INSERT INTO users (email, name, verified_at) VALUES ('old@example.com', 'Old', NOW())"
mkdir -p "$STUDIO_DIR/saas/storage/users/1/projects/x"; echo mine > "$STUDIO_DIR/saas/storage/users/1/projects/x/script.json"
env=$(sha256sum "$STUDIO_DIR/saas/.env")
php -t "$STUDIO_DIR/saas/public" -S "127.0.0.1:$TEST_PORT" "$STUDIO_DIR/saas/public/index.php" > "$tmp/web.log" 2>&1 & echo $! > "$tmp/web.pid"

run() { bash "$root/saas/update.sh" "$@" > "$tmp/out" 2>&1; }
run "$good"; ok "a package without tests is refused" "[ $? != 0 ] && grep -q 'skipped its tests' $tmp/out"
run "$good" --untested; ok "first update" "[ $? = 0 ] && grep -q 'Version 1.0.0 is running' $tmp/out"; [ $bad = 0 ] || cat "$tmp/out"
ok "the old customer is kept and let in" "[ \"\$(sql \"SELECT approval FROM users WHERE email = 'old@example.com'\")\" = approved ]"
ok "settings and customer files are untouched" "[ \"$env\" = \"\$(sha256sum $STUDIO_DIR/saas/.env)\" ] && [ \"\$(cat $STUDIO_DIR/saas/storage/users/1/projects/x/script.json)\" = mine ]"
ok "the service is on again" "[ ! -e $STUDIO_DIR/saas/storage/maintenance ]"

# The next version drops a file, adds one, and changes the packages (npm stands in for the real one).
next="$tmp/next"; mkdir -p "$next"; tar -xzf "$good" -C "$next"; cp -r "$root/scripts" "$next/"; mkdir -p "$next/app"; cp "$root/app/pubspec.yaml" "$next/app/"
rm "$next/saas/RELEASE.json" "$next/saas/MANIFEST" "$next/branding/watermark.png"; echo new > "$next/src/added.ts"; echo >> "$next/package-lock.json"
git -C "$next" init -q; pack "$next" 2.0.0; second="$tmp/dist/shorts-studio-2.0.0-cpanel.tar.gz"
mkdir "$tmp/bin"; printf '#!/bin/bash\n[ -e "%s/npm-fails" ] && exit 1\nln -s "%s/node_modules" node_modules; echo installed > "%s/npm-ran"\n' "$tmp" "$root" "$tmp" > "$tmp/bin/npm"; chmod +x "$tmp/bin/npm"
# update.sh puts Node's own folder first on PATH, so the stand-in goes beside a link to node.
ln -s "$(command -v node)" "$tmp/bin/node"; sed -i "s#^NODE_BIN=.*#NODE_BIN=$tmp/bin/node#" "$STUDIO_DIR/saas/.env"
touch "$tmp/npm-fails"; run "$second" --untested; ok "packages that do not install change nothing" "[ $? != 0 ] && grep -q 'Nothing was changed' $tmp/out && [ ! -e $STUDIO_DIR/src/added.ts ]"; rm "$tmp/npm-fails"

# A video is being made: the update waits for it.
# Held until the update is seen waiting (at most a minute), so a slow machine gives the same result.
rm -f "$tmp/held" "$tmp/out"
( flock 5; touch "$tmp/held"; for _ in $(seq 300); do grep -q 'Waiting for the worker' "$tmp/out" 2>/dev/null && break; sleep 0.2; done ) 5> "$STUDIO_DIR/saas/storage/worker-0.lock" &
until [ -e "$tmp/held" ]; do sleep 0.1; done
run "$second" --untested; ok "second update, after waiting for the video" "[ $? = 0 ] && grep -q 'Waiting for the worker' $tmp/out && [ -e $tmp/npm-ran ]"; [ $bad = 0 ] || cat "$tmp/out"
ok "dropped files go, added files come" "[ ! -e $STUDIO_DIR/branding/watermark.png ] && [ -e $STUDIO_DIR/src/added.ts ]"

snap() { (cd "$STUDIO_DIR" && find . -type f ! -path './saas/storage/*' ! -path './node_modules/*' -print0 | sort -z | xargs -0 sha256sum | sha256sum); }
code=$(snap); users=$(sql 'CHECKSUM TABLE users, plans, settings')
rm -f "$next/saas/RELEASE.json" "$next/saas/MANIFEST"
echo "UPDATE users SET name = 'damaged'; 
CREATE TABLE oops (id INT);
THIS IS NOT SQL;" > "$next/saas/migrations/999_broken.sql"; echo x > "$next/src/bad.ts"
pack "$next" 3.0.0; run "$tmp/dist/shorts-studio-3.0.0-cpanel.tar.gz" --untested
ok "a broken version undoes itself" "[ $? != 0 ] && grep -q 'earlier version is back' $tmp/out"
ok "code exactly as before" "[ '$code' = \"\$(snap)\" ]"
ok "database exactly as before" "[ '$users' = \"\$(sql 'CHECKSUM TABLE users, plans, settings')\" ] && [ -z \"\$(sql \"SHOW TABLES LIKE 'oops'\")\" ]"
ok "and the service is on" "[ ! -e $STUDIO_DIR/saas/storage/maintenance ] && curl -fsS http://127.0.0.1:$TEST_PORT/health | grep -q 2.0.0"
head -c 3000000 "$second" > "$tmp/cut.tar.gz"; run "$tmp/cut.tar.gz"; ok "a half-uploaded file is refused" "[ $? != 0 ] && grep -q 'not complete' $tmp/out"
mkdir -p "$tmp/evil/saas"; echo x > "$tmp/evil/saas/.env"; cp "$STUDIO_DIR/saas/RELEASE.json" "$tmp/evil/saas/"; tar -czf "$tmp/evil.tar.gz" -C "$tmp/evil" saas
run "$tmp/evil.tar.gz"; ok "a package cannot replace the settings" "[ $? != 0 ] && grep -q 'should not' $tmp/out"
run --rollback; ok "going back by hand" "[ $? = 0 ] && curl -fsS http://127.0.0.1:$TEST_PORT/health | grep -q 1.0.0 && [ ! -e $STUDIO_DIR/src/added.ts ] && [ -e $STUDIO_DIR/branding/watermark.png ]"; [ $bad = 0 ] || cat "$tmp/out"
[ $bad = 0 ] && echo && echo "all passed"
exit $bad
