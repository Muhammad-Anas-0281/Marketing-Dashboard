#!/usr/bin/env bash
# Back up the database and every uploaded file into ./backups.
# Old backups are kept; delete the ones you no longer need from the backups folder yourself.
set -euo pipefail
cd "$(dirname "$0")/.."
stamp=$(date +%Y%m%d_%H%M%S)
mkdir -p backups
docker compose exec -T db pg_dump -U dashboard_admin -d email_analytics --format=custom > "backups/db_${stamp}.dump"
docker compose exec -T ingest tar -C /data/uploads -czf - . > "backups/uploads_${stamp}.tgz"
echo "Backup written: backups/db_${stamp}.dump and backups/uploads_${stamp}.tgz"
