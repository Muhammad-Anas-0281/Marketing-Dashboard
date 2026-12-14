#!/bin/bash
# Load every file in the inbox, then rebuild and test the analytics tables.
set -uo pipefail
cd /app
python -m src.main; ingest_rc=$?

cd /app/dbt
[ -d dbt_packages/dbt_utils ] || dbt deps --quiet
dbt source freshness --quiet || echo "warning: no new email data for more than 26 hours"
dbt build; dbt_rc=$?

cd /app
if [ $dbt_rc -ne 0 ]; then
  python -c "from src.notify import send_summary; send_summary([{'step': 'dbt build', 'status': 'failed', 'action': 'dashboards still show the previous data; check logs'}], '[Email Analytics] Data model build failed')"
fi
[ $ingest_rc -eq 0 ] && [ $dbt_rc -eq 0 ]
