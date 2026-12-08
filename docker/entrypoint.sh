#!/bin/sh
# Keep everything the user creates on the /data volume, so the container can be replaced (updates) without losing work.
# Files are linked, never copied; the app writes through the links (writes are in place, not rename-based).
set -e
mkdir -p /data/projects /data/presenters /data/config /data/home
for d in projects presenters; do
  if [ ! -L "/app/$d" ]; then rm -rf "/app/$d"; ln -s "/data/$d" "/app/$d"; fi
done
for f in config/studio.local.json .env .server-token; do
  if [ ! -L "/app/$f" ]; then rm -f "/app/$f"; ln -s "/data/$f" "/app/$f"; fi
done
exec "$@"
