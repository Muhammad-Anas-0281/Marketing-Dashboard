# Email Campaign Analytics Platform

Turns the daily **email campaign sheet** (the Google Sheet with Date, Client, Campaign Name, Domain,
Segmentation Used, Time, Sender, Subject line, Sent, Opens, Clicks, Unsubs, Bounce, Abuses, Hour …)
into one PostgreSQL database, tested data models and an Apache Superset dashboard with a
**campaign view** and a **domain view**. Everything runs in Docker with open-source tools.

## How it works

```
Google Sheet ──(File > Download .xlsx or .csv)──> shared folder / data/inbox
                                                         │  every 15 min: scripts/sync_and_load.sh
                                                         ▼
     pipeline (Python + Polars): find the data tab, check every row, store only the dates that changed
        │  rows with problems -> data/rejected/<file>.errors.csv (+ email), good rows still load
        ▼
  PostgreSQL 16:  raw (every version) ─> dbt: staging (latest version per date) ─> marts (tested)
        ▼
  Superset dashboard "Email Campaign Analytics": Overview · Campaigns · Domains · Timing · Data quality
```

**The same sheet is uploaded every day, at any time, with updated numbers.** The platform handles that:

* **Each upload is the truth for the dates it contains.** When a newer upload contains 2 Sep, the
  2 Sep numbers are *replaced* by the new ones — never added — so opens/clicks that grew are shown
  correctly and nothing is double-counted. Dates not in the newer file keep their last values.
* **Only changed dates are stored.** Each date gets a fingerprint; unchanged dates are not re-stored,
  so the database grows with real changes only. Every version is kept (history / audit).
* **Identical file → skipped.** Uploading exactly the same file twice changes nothing.
* **Any file name** is accepted (e.g. `Campaign Report - Daily Report.xlsx`, `… (1).xlsx`).
  The right tab is found automatically by its column headers; extra/empty columns are ignored.
* **Dates are month/day/year** (`9/2/2026` = 2 September 2026). Excel date cells also work.
* **Rows still being filled in** (campaign typed but no numbers yet) are skipped and counted, not rejected.
  Rows with real problems (e.g. bounces larger than sent, a text in a number column) are rejected with
  the reason; all other rows load.

## Metrics (same definitions as the sheet)

Rates are calculated on **Sent**, exactly like the sheet's % columns, and always as
`SUM(numerator) / SUM(Sent)` — never an average of percentages.

| Metric | Formula | | Metric | Formula |
|---|---|---|---|---|
| Open % | Opens / Sent | | Bounce % | Bounce / Sent |
| Click % | Clicks / Sent | | Abuse % | Abuses / Sent |
| Unsub % | Unsubs / Sent | | Delivered | Sent − Bounce |
| Click-to-open % | Clicks / Opens | | Delivery % | Delivered / Sent |

Opens are indicative (mail privacy features open emails automatically); clicks are the stronger signal.
The sheet's own % columns are not loaded: they are recalculated from the counts (checked: identical).

## The dashboard

| Tab | What it shows |
|---|---|
| **Overview** | Sends, emails sent, Open %, Click %, Bounce %, Abuse %; daily volume and rates; funnel; volume by client |
| **Campaigns** | One row per campaign with every metric; daily trends by campaign; campaign × domain, × segment, subject lines |
| **Domains** | One row per sending domain with deliverability + engagement; domains over the thresholds; daily health; domain × campaign, × sender |
| **Timing** | Open % and Click % by weekday × hour; volume by hour |
| **Data quality** | Every upload (rows valid / rejected / unfinished, dates changed), hours since the last upload, last change per date |

Filters on the left: Date range, Client, Campaign, Domain, Segment, Sender, Subject line. Clicking a row
in a table filters the other charts (cross-filtering). Everything is created by `make bootstrap`.

## Repository layout

| Path | What |
|---|---|
| `ingest/` | Pipeline (`src/`), header map `config/column_map.yaml`, raw-table DDL, tests + sample files, Dockerfile, `run.sh` |
| `dbt/` | Models: `stg_email_sends` → `fct_email_sends`, `dim_campaign`, `dim_domain`, `dim_date`, `funnel_stages`, `rpt_date_versions`; `models/revenue/` (future, switched off) |
| `superset/` | Superset image, `superset_config.py`, `bootstrap_superset.py` (datasets, metrics, charts, dashboard, filters, viewer role, alerts) |
| `db/init/01_init.sh` | Creates schemas and least-privilege users on first database start |
| `scripts/` | `sync_and_load.sh` (cron, every 15 min), `backup.sh` (nightly) |
| `docker-compose.yml` / `.prod.yml` | Stack / production overrides · `nginx/` reverse proxy · `.github/workflows/` CI + deploy |
| `data/` | git-ignored: `inbox/`, `processed/YYYY/MM/`, `rejected/` |
| `docs/Project_Report.pdf` | Manager report |

## Quick start (laptop)

```bash
cp .env.example .env          # replace every change_me; set APP_UID/APP_GID to `id -u` / `id -g`
chmod 600 .env
make build && make up         # first build takes a few minutes
cp ~/Downloads/"Your Sheet.xlsx" data/inbox/
make load                     # load + build models (≈10 s)
make bootstrap                # creates the dashboard (run once; safe to repeat)
# open http://localhost:8088/superset/dashboard/email-analytics/
```

## Documents

1. **[External_set_up.md](External_set_up.md)** — what you must arrange outside the code (secrets, server, folder, email, users).
2. **[running_process.md](running_process.md)** — step by step: first run, daily use, users, alerts, production, troubleshooting.
3. **[IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)** — the plan this version implements.

## Make targets

`up down build ps logs` · `load` (sync + load if the inbox has files) · `run` (load + dbt now) · `ingest` · `dbt` ·
`bootstrap` (Superset objects) · `test` (unit tests in Docker) · `psql` · `backup` · `export` · `deploy` · `reset CONFIRM=yes` (dev only)

## Revenue (future)

Revenue is not part of the current sheet. The models are ready and switched off; when a complete revenue
sheet exists (Date, Campaign Name, Revenue, Orders, Cost), set `REVENUE_ENABLED=true` — see running_process.md §9.

## Testing

* `make test` — 19 unit tests (dates m/d/Y, Excel cells, rejects, unfinished rows, fingerprints, tab detection).
* CI (`.github/workflows/ci.yml`) also runs the database tests: day-1 load, day-2 re-upload replaces numbers,
  identical upload skipped, wrong layout fails cleanly; then loads the sample files and runs `dbt build` (22 tests).
