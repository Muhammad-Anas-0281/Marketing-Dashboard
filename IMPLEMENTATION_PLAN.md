# Implementation Plan — adapt the platform to the real daily sheet

This plan takes the platform from the generic implementation guide to the real data source,
the daily Google Sheet export, and finishes it so that it runs end to end on a laptop and a
server. The decisions below are fixed. Status is tracked with check boxes.

## 0. Fixed decisions

| Topic | Decision |
|---|---|
| Source | The Google Sheet tab is downloaded (File → Download → `.xlsx` or `.csv`) and the file is dropped into the inbox. Any file name is accepted. In production, a shared folder is synced to the inbox by rclone every 15 minutes. |
| Row grain | One row = one individual send (date, client, campaign, domain, segment, time, sender, subject). |
| Dates / times | `Date` is month/day/year (9/2/2026 = 2 Sep 2026); `Time` is 12-hour (`11:04:00 PM`). Real Excel date/time cells are also accepted. Formats live in `column_map.yaml`. |
| Re-uploads | The same full sheet arrives every day (at any time) with growing opens/clicks. **Each upload is the truth for every date it contains.** For each date the pipeline hashes that date's rows; only dates whose content changed get a new version. Dashboards always read the latest version of every date, so numbers are replaced, never double-counted. Older versions stay in the database as history. Re-uploading an identical file is skipped. |
| Blank / unfinished rows | Completely empty rows are ignored. Rows with a campaign but no numbers yet (data entry still in progress) are counted as *skipped* and load automatically once filled in. Rows with wrong values are rejected with a reason into an errors file and reported by email; good rows still load. |
| Metrics | Rates are calculated from counts on **Sent**, matching the sheet: Open % = Opens/Sent, Click % = Clicks/Sent, Unsub % = Unsubs/Sent, Bounce % = Bounce/Sent, Abuse % = Abuses/Sent. Extra: Delivered = Sent − Bounce, delivery rate, click-to-open rate. The sheet's % columns are never summed or averaged. |
| Views | Two main dashboard views: **Campaign view** and **Domain view**, plus Overview, Timing and Data quality tabs, all on one Superset dashboard with shared filters. |
| BI tool | Apache Superset (already in the stack). Datasets, metrics, charts, dashboard, filters and viewer role are created by a script, so a new install needs no manual dashboard building. |
| Revenue | Not part of v1 (the revenue sheet is not complete). The code path is kept: files whose name starts with `revenue` are loaded with the same versioning, and the dbt revenue models are switched on with one setting (`revenue_enabled`). |

## 1. Ingestion pipeline (`ingest/`)

- [x] `config/column_map.yaml`: new `sends` mapping for the 20 sheet columns (the `%` columns are dropped), `revenue` mapping by campaign name + date, `settings` (date formats, time formats, optional sheet name).
- [x] `readers.py`: read CSV or Excel; with Excel, pick the tab that contains the required headers (or the configured tab) and find the header row automatically; normalise headers (case, spaces).
- [x] `schemas.py`: types and rules for `sends` and `revenue`; m/d/Y dates; 12-hour times; numbers with commas; blank-row and incomplete-row handling; rejection reasons.
- [x] `loader.py` + `sql/raw_tables.sql`: `raw.email_sends` (one row per send per version), `raw.date_versions` (date, load, content hash, row count), `raw.revenue`, `ops.ingestion_log` with new counters (skipped rows, dates in file, dates changed, date range).
- [x] `main.py`: any file name accepted (`revenue*` → revenue, everything else → sends); per-date versioning in one transaction; archive with a timestamp prefix so daily downloads with the same name never overwrite each other; clear summary output and email on failed/partial loads.
- [x] Unit tests for parsing, validation, header detection and versioning.

## 2. Database and dbt (`dbt/`)

- [x] Sources: `raw.email_sends`, `raw.date_versions`, `raw.revenue`.
- [x] `staging.stg_email_sends`: latest version of each date, cleaned dimensions, `delivered`, `send_hour`, `send_key`.
- [x] `marts.fct_email_sends`: one row per send with date attributes — the single dataset behind both views.
- [x] `marts.dim_campaign`, `marts.dim_domain`, `marts.dim_date`.
- [x] `marts.funnel_stages` (Sent → Delivered → Opened → Clicked) and `marts.rpt_date_versions` (which upload last changed each date).
- [x] Revenue models in `models/revenue/`, disabled by default (`REVENUE_ENABLED=false` in `.env`).
- [x] Data tests: not-null keys, non-negative counts, bounce ≤ sent, unique (load, row), freshness.
- [x] Pin dbt to a stable release and install `dbt_utils` at image build time.

## 3. Superset (`superset/`)

- [x] `bootstrap_superset.py` (idempotent, re-runnable):
  - database connection with the read-only user;
  - datasets with `send_date` as time column and all saved metrics with formats;
  - charts and the dashboard **Email Campaign Analytics** with tabs *Overview · Campaigns · Domains · Timing · Data quality*;
  - native filters: Date range, Client, Campaign, Domain, Segment, Sender, plus cross-filtering;
  - an `Email Analytics Viewer` role with access to the datasets (viewers = Gamma + this role);
  - alerts (bounce, abuse, no data) and daily/weekly reports, created only when SMTP is configured.
- [x] `superset_config.py`: enable the security API for the role setup; keep the rest.

## 4. Operations

- [x] `docker-compose.yml`: pipeline runs as the host user (`APP_UID`/`APP_GID`) so it can move files on any server; dbt packages baked into the image.
- [x] `scripts/sync_and_load.sh` (replaces `daily_run.sh`): rclone sync if configured → exit quietly if the inbox is empty → pipeline. Cron every 15 minutes, so uploads at any time appear within about 15 minutes.
- [x] `scripts/backup.sh` unchanged in purpose; Makefile targets `bootstrap`, `load`, `reset`.
- [x] CI workflow updated to the new fixtures and models.

## 5. Verification

- [x] `pytest` and `ruff` pass.
- [x] Synthetic fixture files load; dbt build passes.
- [x] The real sample rows (pasted 35 rows) load with correct dates (2 Sep 2026), hours and totals equal to the sheet's sums.
- [x] A second upload of the same sheet with higher opens/clicks replaces the numbers (totals equal the new sheet, not the sum of both); an identical re-upload is skipped.
- [x] Superset bootstrap runs twice without errors; dashboard opens and every tab renders (checked in a browser).

## 6. Documentation

- [x] README, External_set_up.md and running_process.md updated to the new flow.

## 7. After implementation — external items (done by the user)

Real `.env` secrets, `APP_UID/APP_GID`, SMTP account, shared upload folder + rclone remote, server/DNS/HTTPS, GitHub repository and deploy secrets, uptime monitor and off-server backups, Superset user accounts. Details in `External_set_up.md`.
