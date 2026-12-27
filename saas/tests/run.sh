#!/usr/bin/env bash
# Runs every test of the hosted service against a throwaway MySQL. Nothing outside a temporary folder is touched.
#   saas/tests/run.sh            all but render, which makes a video (npm run test:saas does both)
#   saas/tests/run.sh e2e        one or more (wording e2e settings stores remote backup move update render)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
base=${TEST_TMP:-/dev/shm}; [ -d "$base" ] && [ -w "$base" ] || base=/tmp
dir=$(mktemp -d "$base/shark-test.XXXXXX")
pid=
# Ubuntu's AppArmor profile lets mysqld write under /tmp only.
db=$(mktemp -d /tmp/shark-db.XXXXXX)
trap 'if [ -n "$pid" ]; then kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null; fi; rm -rf "$dir" "$db"' EXIT
[ -d "$here/../vendor" ] || (cd "$here/.." && composer install --quiet --no-interaction)

if [ -z "${TEST_DB_PORT:-}" ]; then
  port=$((20000 + RANDOM % 10000)) # below 32768: Linux gives the ports above to outgoing connections
  mysqld=$(command -v mysqld || echo /usr/sbin/mysqld)
  "$mysqld" --no-defaults --initialize-insecure --innodb-redo-log-capacity=8M --datadir="$db/data" --log-error="$db/init.log" || { cat "$db/init.log"; exit 1; }
  "$mysqld" --no-defaults --datadir="$db/data" --port=$port --bind-address=127.0.0.1 --socket="$db/s" --mysqlx=OFF --skip-log-bin --pid-file="$db/pid" --innodb-redo-log-capacity=8M --innodb-flush-log-at-trx-commit=0 --log-error="$db/run.log" &
  pid=$!
  for _ in $(seq 100); do mysqladmin --no-defaults -uroot -S "$db/s" ping >/dev/null 2>&1 && break; sleep 0.2; done
  mysql --no-defaults -uroot -S "$db/s" -e "CREATE USER t@'%' IDENTIFIED BY 'testpass'; GRANT ALL ON *.* TO t@'%'" || { cat "$db/run.log"; exit 1; }
  export TEST_DB_PORT=$port
fi
export TMPDIR="$dir"
# Side by side, each with its own database and ports.
bad=0; n=0; port=$((10000 + RANDOM % 9000)); names=(); jobs=()
for t in ${@:-wording e2e settings stores remote backup move update}; do
  n=$((n + 10))
  db_name="shark_$t"
  mysql --no-defaults -ut -ptestpass -h127.0.0.1 -P"$TEST_DB_PORT" -e "CREATE DATABASE IF NOT EXISTS $db_name CHARACTER SET utf8mb4" 2>/dev/null
  if [ -f "$here/$t.php" ]; then cmd=(php "$here/$t.php"); else cmd=(bash "$here/$t.sh"); fi
  TEST_DB_NAME=$db_name TEST_PORT=$((port + n)) "${cmd[@]}" > "$dir/$t.out" 2>&1 &
  names+=("$t"); jobs+=($!)
done
for i in "${!names[@]}"; do
  rc=0; wait "${jobs[$i]}" || rc=1
  if [ $rc = 0 ]; then echo "== ${names[$i]}: passed ($(grep -c '  ok ' "$dir/${names[$i]}.out") checks)"; else echo "== ${names[$i]}: FAILED"; grep -v '^  ok ' "$dir/${names[$i]}.out"; bad=1; fi
done
exit $bad
