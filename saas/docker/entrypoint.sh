#!/bin/bash
# web: update the database, then serve. jobs: renewals, clean-up, alerts and backups, every minute.
set -euo pipefail
cd /app/saas
mkdir -p /data && chown www-data:www-data /data
as() { gosu www-data "$@"; }
for i in $(seq 60); do php -r 'require "vendor/autoload.php"; App\Env::load("."); App\Db::pdo();' 2>/dev/null && break; [ "$i" = 60 ] && { echo "The database does not answer. Check DB_HOST, DB_NAME, DB_USER and DB_PASS."; exit 1; }; sleep 2; done
case "${1:-web}" in
  web)
    # A copy before each new version changes the database.
    if [ "$(as php bin/migrate.php --pending)" != 0 ]; then
      as mkdir -p /data/backups/updates
      as php bin/backup.php "/data/backups/updates/before-$(php -r 'require "vendor/autoload.php"; echo App\Watch::version();')-$(date -u +%Y%m%d-%H%M%S).sql.gz"
      as php bin/migrate.php
    fi
    as php bin/health.php
    set +u; . /etc/apache2/envvars; set -u # Debian's file reads variables that are not set
    mkdir -p "$APACHE_RUN_DIR" "$APACHE_LOCK_DIR"
    exec apache2 -DFOREGROUND ;;
  jobs)
    until [ "$(as php bin/migrate.php --pending)" = 0 ]; do sleep 3; done
    while true; do as php bin/worker.php || true; sleep 60 & wait $!; done ;;
  *) exec "$@" ;;
esac
