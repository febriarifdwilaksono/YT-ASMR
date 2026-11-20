#!/bin/sh
# Restore a backup into the running stack (run on the server, in the deploy/ folder):
#   ./restore.sh backups/auraflow-20261120-030000.dump
# The app is stopped during the restore and started again afterwards.
set -eu
f="${1:?usage: ./restore.sh backups/<file>.dump}"
[ -f "$f" ] || { echo "No such file: $f"; exit 1; }
printf 'This REPLACES the current database with %s. Type "restore" to continue: ' "$f"; read -r ok
[ "$ok" = "restore" ] || { echo "Cancelled."; exit 1; }
docker compose stop app
docker compose exec -T db sh -c 'pg_restore -U auraflow -d auraflow --clean --if-exists --no-owner' < "$f"
docker compose start app
echo "✓ Restored $f"
