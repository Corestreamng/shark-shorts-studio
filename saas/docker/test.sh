#!/usr/bin/env bash
# Starts the finished images and uses them: sign up, write a script, make a real video in the isolated renderer.
#   IMAGE=shark-shorts-studio TAG=0.4.0 bash saas/docker/test.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
P=shark-test-$$; E=$(mktemp)
cat > "$E" <<ENV
APP_URL=http://web
APP_KEY=$(openssl rand -base64 32)
WORKER_KEY=$(openssl rand -hex 32)
DB_PASS=$(openssl rand -hex 16)
MAIL_HOST=log
ALLOWED_EMAILS=@example.com
AI_TEST_MODE=mock
IMAGE=${IMAGE:-shark-shorts-studio}
TAG=${TAG:-latest}
ENV
dc() { docker compose -p "$P" -f saas/docker/compose.yml --env-file "$E" "$@"; }
trap 'rc=$?; [ $rc = 0 ] || dc logs --tail 60; dc down -v --timeout 5 >/dev/null 2>&1; rm -f "$E"; exit $rc' EXIT
dc up -d --no-build
for i in $(seq 90); do dc exec -T web curl -fsS http://127.0.0.1/health >/dev/null 2>&1 && break; sleep 2; done
echo "isolation"
dc exec -T renderer sh -c '! timeout 8 node -e "fetch(\"https://example.com\").then(()=>process.exit(0),()=>process.exit(1))"' && echo "  ok    the renderer has no internet"
dc exec -T renderer sh -c '! env | grep -E "APP_KEY|DB_PASS|MAIL_|_API_KEY="' && echo "  ok    the renderer has no secrets but its own"
dc exec -T renderer sh -c '! timeout 5 node -e "require(\"net\").connect(3306,\"db\").on(\"connect\",()=>process.exit(0)).on(\"error\",()=>process.exit(1))"' && echo "  ok    the renderer cannot reach the database"
dc exec -T -u www-data web php saas/docker/try.php
echo "restart keeps everything"
dc up -d --no-build --force-recreate web >/dev/null 2>&1
for i in $(seq 60); do dc exec -T web curl -fsS http://127.0.0.1/health >/dev/null 2>&1 && break; sleep 2; done
dc exec -T -u www-data web php -r 'require "saas/vendor/autoload.php"; App\Env::load("saas"); exit((int) App\Db::value("SELECT COUNT(*) FROM users") === 1 ? 0 : 1);' && echo "  ok    the account is still there"
