#!/bin/bash
# Nightly database backup (analytics data + Superset dashboards/users). Keeps 14 days locally.
#   0 2 * * *  /opt/email-analytics/scripts/backup.sh >> /opt/email-analytics/logs/backup.log 2>&1
# If BACKUP_REMOTE is set in .env (an rclone destination), each dump is also copied off the server.
set -euo pipefail
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP"
set -a; source .env; set +a
STAMP=$(date +%F)
mkdir -p backups
for DB in "$DB_NAME" superset_meta; do
  docker compose exec -T db pg_dump -U "$POSTGRES_ADMIN_USER" -Fc "$DB" > "backups/${DB}_${STAMP}.dump"
done
find backups -name "*.dump" -mtime +14 -delete
echo "$(date -Is) backup written: backups/*_${STAMP}.dump"
if [ -n "${BACKUP_REMOTE:-}" ] && command -v rclone >/dev/null; then
  rclone copy backups "$BACKUP_REMOTE" --max-age 25h && echo "$(date -Is) copied to $BACKUP_REMOTE"
fi
