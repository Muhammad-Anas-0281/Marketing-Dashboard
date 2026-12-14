# Everyday commands. On the server put COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml in .env,
# then every command below (and the cron script) uses the production settings automatically.
COMPOSE = docker compose

up:        ; $(COMPOSE) up -d
down:      ; $(COMPOSE) down
build:     ; $(COMPOSE) --profile jobs build
ps:        ; $(COMPOSE) ps
logs:      ; $(COMPOSE) logs -f --tail 100
run:       ; $(COMPOSE) run --rm pipeline
load:      ; ./scripts/sync_and_load.sh
ingest:    ; $(COMPOSE) run --rm pipeline python -m src.main
dbt:       ; $(COMPOSE) run --rm pipeline bash -c "cd dbt && dbt build"
bootstrap: ; set -a && . ./.env && set +a && python3 superset/bootstrap_superset.py
test:      ; $(COMPOSE) run --rm --no-deps -v ./ingest/tests:/app/tests:ro pipeline python -m pytest -q -p no:cacheprovider -W ignore::FutureWarning tests
psql:      ; $(COMPOSE) exec db bash -c 'psql -U $$POSTGRES_USER -d analytics'
backup:    ; ./scripts/backup.sh
fixtures:  ; python3 ingest/tests/make_fixtures.py
export:    ; $(COMPOSE) exec superset superset export-dashboards -f /tmp/d.zip && \
             $(COMPOSE) cp superset:/tmp/d.zip superset/exports/dashboards.zip
deploy:    ; git pull --ff-only && $(COMPOSE) --profile jobs build && $(COMPOSE) up -d

# Deletes ALL data (database, Superset settings, archived files). Development only.
reset:
	@[ "$(CONFIRM)" = "yes" ] || { echo "This deletes ALL data. To continue: make reset CONFIRM=yes"; exit 1; }
	$(COMPOSE) down -v
	find data/inbox data/processed data/rejected -type f ! -name .gitkeep -delete

.PHONY: up down build ps logs run load ingest dbt bootstrap test psql backup fixtures export deploy reset
