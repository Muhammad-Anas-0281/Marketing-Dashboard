#!/bin/bash
# Load any sheet export waiting in data/inbox. Safe to run as often as you like:
#   */15 * * * *  /opt/email-analytics/scripts/sync_and_load.sh >> /var/log/email-analytics.log 2>&1
# 1. If SYNC_REMOTE is set in .env (an rclone remote, e.g. company_drive:EmailAnalytics/inbox),
#    files are first moved from that shared folder into data/inbox.
# 2. If the inbox is empty, it stops immediately (no Docker work).
# 3. Otherwise it runs the pipeline: load -> dbt build -> email on problems.
set -euo pipefail
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP"
INBOX="$APP/data/inbox"
SYNC_REMOTE="$(grep -E '^SYNC_REMOTE=' .env 2>/dev/null | cut -d= -f2- || true)"

exec 9>"/tmp/email-analytics-$(id -u).lock"
flock -n 9 || { echo "$(date -Is) previous run still active - skipping"; exit 0; }

if [ -n "$SYNC_REMOTE" ]; then
  if command -v rclone >/dev/null; then
    # --min-age: never take a file that is still being uploaded to the shared folder
    rclone move "$SYNC_REMOTE" "$INBOX" --include "*.{xlsx,xlsm,xls,csv,XLSX,CSV}" --min-age 2m \
      --log-level ERROR || echo "$(date -Is) WARNING: could not sync from $SYNC_REMOTE"
  else
    echo "$(date -Is) WARNING: SYNC_REMOTE is set but rclone is not installed"
  fi
fi

files=$(find "$INBOX" -maxdepth 1 -type f \( -iname '*.xlsx' -o -iname '*.xlsm' -o -iname '*.xls' -o -iname '*.csv' \) \
        ! -name '.*' ! -name '~$*' | wc -l)
[ "$files" -eq 0 ] && exit 0

# A file copied in during the last minute may still be incomplete: give it time.
if [ -n "$(find "$INBOX" -maxdepth 1 -type f -newermt '-60 seconds' 2>/dev/null)" ]; then
  sleep 60
fi

echo "=== $(date -Is) loading $files file(s)"
rc=0
docker compose run --rm pipeline || rc=$?
echo "=== $(date -Is) finished (exit $rc)"
exit $rc
