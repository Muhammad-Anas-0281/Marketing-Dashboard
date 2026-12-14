#!/bin/bash
# Separate database for the upload-service tests (make test-ingest), so the tests never touch real data.
# Runs once on the first start of an empty volume. On an existing volume run it by hand:
#   docker compose exec db bash /docker-entrypoint-initdb.d/02-test-db.sh
set -euo pipefail
TEST_DB="${POSTGRES_DB}_test"
if psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -tAc "SELECT 1 FROM pg_database WHERE datname = '${TEST_DB}'" | grep -q 1; then
  echo "${TEST_DB} already exists"
  exit 0
fi
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -c "CREATE DATABASE ${TEST_DB} OWNER ingest_user"
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" <<SQL
REVOKE ALL ON DATABASE ${TEST_DB} FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA raw   AUTHORIZATION ingest_user;
CREATE SCHEMA ops   AUTHORIZATION ingest_user;
CREATE SCHEMA marts AUTHORIZATION ingest_user;
SQL
echo "${TEST_DB} created"
