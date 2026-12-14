#!/bin/bash
# Runs once, on the first start of an empty database volume.
# ingest_user owns the data (writes raw + ops, defines marts views); web_ro can only read.
set -euo pipefail
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE ingest_user LOGIN PASSWORD '${INGEST_DB_PASSWORD}';
CREATE ROLE web_ro LOGIN PASSWORD '${WEB_DB_PASSWORD}';
REVOKE ALL ON DATABASE ${POSTGRES_DB} FROM PUBLIC;
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO ingest_user, web_ro;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA raw   AUTHORIZATION ingest_user;
CREATE SCHEMA ops   AUTHORIZATION ingest_user;
CREATE SCHEMA marts AUTHORIZATION ingest_user;
GRANT USAGE ON SCHEMA ops, marts TO web_ro;
ALTER DEFAULT PRIVILEGES FOR ROLE ingest_user IN SCHEMA ops, marts GRANT SELECT ON TABLES TO web_ro;
ALTER ROLE web_ro SET default_transaction_read_only = on;
ALTER ROLE web_ro SET statement_timeout = '30s';
SQL
