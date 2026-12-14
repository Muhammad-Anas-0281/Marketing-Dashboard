# Plan: Email Analytics Dashboard (Next.js edition)

**Status: implemented.** How to run and use it: [README.md](README.md).

A separate, self-contained project in this folder. Same data flow and rules as the Superset
platform in the parent folder, rebuilt as new files, with a custom Next.js dashboard instead of
Superset and one simple login instead of Superset's admin and user management.

## Decisions

| Topic | Decision |
|---|---|
| Input | The daily Google Sheet export (.xlsx / .xls / .xlsm / .csv), uploaded **in the web app** (drag & drop). No inbox folder or cron needed. |
| Re-uploads | Same rule as before: each upload is the truth for the dates it contains. Changed dates get a new version, unchanged dates are not stored again, identical files are skipped. No double counting. |
| Record keeping | Every upload is recorded: file kept on disk, row counts, dates changed, tab used, who/when, and every rejected row with its reason (downloadable). |
| Row rules | Month/day/year dates; Excel date/time cells; best-matching tab chosen automatically; blank rows ignored; rows with a campaign but no numbers yet are "unfinished" (skipped, counted); bad rows rejected with a reason while good rows load. |
| Metrics | Rates on **Sent**, like the sheet: Open %, Click %, Unsub %, Bounce %, Abuse %; plus Delivered (Sent − Bounce), Delivery %, Click-to-open %. Always SUM/SUM. |
| Login | Username `admin`, password `tww123` (set in `.env`, change for production). Signed session cookie; every page and API requires it. No admin screens. |
| Backend | **ingest** service: Python 3.12 + FastAPI + Polars (same proven parsing as before, rewritten). **web** reads PostgreSQL directly (read-only user). |
| Data layer | PostgreSQL 16: `raw` (every version), `ops` (uploads, rejected rows), `marts` (views: latest version per date). Views instead of dbt so the dashboard is current the moment an upload finishes. |
| Frontend | Next.js 16 (App Router, server components) + TypeScript + Tailwind CSS 4 + Apache ECharts 6 + lucide icons. Light and dark mode. |
| Deployment | Docker Compose: `db`, `ingest`, `web`. Web on `http://localhost:3000`. |
| Not included | Revenue (future, as before) and email alerts. Threshold alerts are shown inside the app. |

## Pages

| Page | Content |
|---|---|
| **Login** | Username + password |
| **Overview** | 11 KPI cards with change vs previous period and sparklines; daily volume + Open % (combo); rates trend; funnel; client share (donut); top campaigns; top domains; client → campaign treemap; alerts panel |
| **Campaigns** | Full campaign table (all metrics, sort, search, CSV export); bubble chart (Sent vs Click %, size = Opens); Open % / Click % trends of top campaigns; campaign × domain, × segment, subject lines. Click a campaign → **campaign detail** page |
| **Domains** | Full domain table; domains over thresholds; bounce/abuse/unsub trends; Open % trend of top domains; volume by domain; domain × campaign, × sender. Click a domain → **domain detail** page |
| **Clients** | Client table, share of volume, engagement by client (radar/bars), client × campaign |
| **Segments & subjects** | Segment table + chart; subject-line ranking (best Open %/Click %) |
| **Timing** | Weekday × hour heatmaps (Open %, Click %, volume); by hour; by weekday |
| **Sends** | Every send row (search, sort, paginate, CSV export) |
| **Uploads** | Drag & drop upload with result summary; upload history (download the original file and rejected rows); hours since the last upload; versions per date |

A filter bar on every dashboard page: date range (presets + custom), client, campaign, domain,
segment, sender (multi-select). Filters live in the URL, so a filtered view can be bookmarked.

## Steps

1. **Ingest service + database**: schema, role setup, readers (tab and header detection),
   row rules, per-date versioning, upload API, file archive, rejected rows table, pytest suite.
2. **Next.js foundation**: project setup, login and session, protected routes, layout
   (sidebar, top bar, theme), filter bar, database access, metric helpers.
3. **Dashboard pages**: Overview, Campaigns (+ detail), Domains (+ detail), Clients,
   Segments & subjects, Timing, Sends — all charts and tables.
4. **Uploads page**: upload flow, history, downloads, data-quality views.
5. **Setup**: Docker images, compose, `.env.example`, Makefile, backup script, README.
6. **Verification**: unit tests; type-check and production build; full stack in Docker;
   upload the sample files (day 1, day 2 re-upload, identical re-upload); upload the real sheet
   and check totals against the sheet; click through every page in a browser.
