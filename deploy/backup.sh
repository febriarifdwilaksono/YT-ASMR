#!/bin/sh
# Postgres backups for AuraFlow (runs inside the "backup" container).
#   backup.sh loop   → daily at BACKUP_HOUR_UTC, keeps BACKUP_KEEP_DAYS days
#   backup.sh now    → one backup immediately
set -eu
KEEP="${BACKUP_KEEP_DAYS:-14}"; HOUR="${BACKUP_HOUR_UTC:-3}"; DIR=/backups
mkdir -p "$DIR"

run_backup() {
  f="$DIR/auraflow-$(date -u +%Y%m%d-%H%M%S).dump"
  # custom format: compressed, restorable table by table with pg_restore
  if pg_dump -Fc --no-owner --no-privileges -f "$f.part"; then
    mv "$f.part" "$f"
    echo "[backup] ✓ $(basename "$f") ($(du -h "$f" | cut -f1))"
  else
    rm -f "$f.part"; echo "[backup] ✗ pg_dump failed" >&2; return 1
  fi
  find "$DIR" -name 'auraflow-*.dump' -type f -mtime +"$KEEP" -print -delete | sed 's/^/[backup] pruned /'
}

case "${1:-now}" in
  now) run_backup ;;
  loop)
    echo "[backup] daily at ${HOUR}:00 UTC, keeping ${KEEP} days"
    run_backup || true   # one right away so a fresh install is covered
    while true; do
      now=$(date -u +%s); target=$(date -u -d "$(date -u +%Y-%m-%d) ${HOUR}:00:00" +%s 2>/dev/null || echo $((now + 86400)))
      [ "$target" -le "$now" ] && target=$((target + 86400))
      sleep $((target - now)); run_backup || true
    done ;;
  *) echo "usage: backup.sh now|loop" >&2; exit 2 ;;
esac
