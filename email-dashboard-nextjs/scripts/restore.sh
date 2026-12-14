#!/usr/bin/env bash
# Restore a backup made by backup.sh:
#   scripts/restore.sh backups/db_YYYYMMDD_HHMMSS.dump [backups/uploads_YYYYMMDD_HHMMSS.tgz]
# The database is replaced by the backup. Uploaded files from the backup are unpacked next to
# the current ones (same names are overwritten).
set -euo pipefail
cd "$(dirname "$0")/.."
db=${1:?usage: scripts/restore.sh backups/db_<stamp>.dump [backups/uploads_<stamp>.tgz]}
up=${2:-}
read -r -p "This replaces the dashboard database with $db. Type yes to continue: " ok
[ "$ok" = "yes" ] || { echo "Cancelled"; exit 1; }
docker compose exec -T db pg_restore -U dashboard_admin -d email_analytics --clean --if-exists --no-owner --role=ingest_user < "$db"
docker compose exec -T db psql -U dashboard_admin -d email_analytics -c "GRANT SELECT ON ALL TABLES IN SCHEMA ops, marts TO web_ro;" >/dev/null
if [ -n "$up" ]; then
  docker compose exec -T ingest tar -C /data/uploads -xzf - < "$up"
fi
echo "Restored."
