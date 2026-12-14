# Shortcuts. Run `make help` to list them.
SAMPLES := ingest/tests/samples

.PHONY: help setup up down restart ps logs build test test-ingest test-web demo backup restore psql

help:            ## list the commands
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-12s %s\n", $$1, $$2}'

setup:           ## first-time setup: create .env with random secrets (login stays admin / tww123)
	@if [ -f .env ]; then echo ".env already exists - leaving it alone"; else \
	  cp .env.example .env; \
	  for k in AUTH_SECRET POSTGRES_PASSWORD INGEST_DB_PASSWORD WEB_DB_PASSWORD INGEST_TOKEN; do \
	    sed -i "s|^$$k=change_me|$$k=$$(openssl rand -hex 24)|" .env; done; \
	  chmod 600 .env; echo ".env created"; fi

up:              ## build and start everything, then open http://localhost:3000
	docker compose up -d --build
	@echo "Dashboard: http://localhost:3000  (login admin / tww123 unless changed in .env)"

down:            ## stop everything (data is kept)
	docker compose down

restart:         ## restart the containers
	docker compose restart

ps:              ## show container status
	docker compose ps

logs:            ## follow the logs
	docker compose logs -f --tail=100

build:           ## rebuild the images
	docker compose build

test: test-ingest test-web ## run all tests

test-ingest:     ## upload service tests (inside the running container, in the separate test database)
	docker compose exec -T -e RUN_DB_TESTS=1 ingest python -m pytest -q -p no:cacheprovider

test-web:        ## web unit tests + type check
	cd web && npm ci --no-audit --no-fund && npm run typecheck && npm test

demo:            ## load the 60-day synthetic demo sheet (for trying the dashboard)
	docker compose cp $(SAMPLES)/demo_60_days.xlsx ingest:/tmp/demo_60_days.xlsx
	docker compose exec -T ingest python -m app.upload_file /tmp/demo_60_days.xlsx "make demo"

backup:          ## back up the database and uploaded files into ./backups
	scripts/backup.sh

restore:         ## restore a backup: make restore DB=backups/db_x.dump [UP=backups/uploads_x.tgz]
	scripts/restore.sh $(DB) $(UP)

psql:            ## open a SQL prompt on the database
	docker compose exec db psql -U dashboard_admin -d email_analytics
