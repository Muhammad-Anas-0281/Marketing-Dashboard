# Email Analytics Dashboard — Next.js edition

A self-contained web app for the daily email report sheet. Upload the sheet once a day in the
browser; every dashboard (overview, campaigns, domains, clients, segments, subject lines, timing,
every single send) updates the moment the upload finishes.

- **One login:** username `admin`, password `tww123` (change it in `.env` before going live).
- **Input:** the Google Sheet downloaded as **.xlsx** (or .csv / .xls / .xlsm). Upload the *whole*
  sheet every day; corrected numbers replace old ones and nothing is ever counted twice.
- **Everything is recorded:** every uploaded file is kept, together with what changed, which rows
  were rejected and why.

> This folder is a separate project. It does not use or change the Superset platform in the
> parent folder, and it can run at the same time (it uses ports 3000 and 5433).

---

## 1. Start it (first time)

You need **Docker** with the Compose plugin (`docker compose version` should work).

```bash
cd email-dashboard-nextjs
make setup        # creates .env with random internal passwords
make up           # builds and starts everything (first build takes a few minutes)
```

Open **http://localhost:3000** and sign in with `admin` / `tww123`.

Without `make`: `cp .env.example .env`, replace every `change_me` with a random value
(`openssl rand -hex 24`), then `docker compose up -d --build`.

Want to look around before using real data? `make demo` loads a 60-day synthetic sheet.

## 2. Daily routine (about one minute)

1. Open the Google Sheet → **File → Download → Microsoft Excel (.xlsx)**.
2. In the dashboard click **Upload** (top right) and drop the file on the page.
3. Read the result card:

| Result | Meaning |
|---|---|
| **Dashboards updated** | Some dates in the file had new or corrected numbers, and those dates were replaced. The card shows how many dates were updated, how many rows were loaded and the dates the data covers. |
| **Already up to date** | The file was read, but none of its numbers differ from what is already loaded. Nothing changes on the dashboards. Normal on a day when the sheet was not edited. |
| **This exact file was uploaded before** | The same file (byte for byte) was uploaded earlier; nothing to do. |
| **This file could not be loaded** | Nothing was loaded; the message says why (e.g. no tab has the columns Date, Campaign Name and Sent). |

If some rows have a problem, an orange box under the result lists the reasons. All other rows are
still loaded. **Rows to fix (CSV)** downloads those rows with the sheet row number and the problem;
fix them in the Google Sheet and the next upload picks them up.

The **Upload & history** page shows how long ago the last upload was (orange after 26 hours), the
history of every upload in plain words with links to the original file and its rows to fix, and
(under **Data by date**) how many times each date's numbers have changed.

Every dashboard has a **Refresh** button next to the filters. It reloads the numbers from the
database without losing the filters, for example when someone else uploaded while the page was open.

## 3. How uploads are handled

- **Each upload is the truth for the dates it contains.** For every date in the file the app
  compares the rows with what it already has. Dates whose numbers changed get a new version; the
  dashboards always use the latest version. Dates that did not change are not stored again.
- **Dates missing from a file are kept** as they were (uploading only this week's rows does not
  delete last month).
- **Identical file** (same bytes) → recorded as *unchanged*, nothing else happens.
- **The right tab is found automatically** — the tab with the most recognised columns (e.g.
  "Daily Reports"), even if title rows sit above the header row.
- **Row rules:** dates are month/day/year (as in the sheet) or real Excel dates; blank rows are
  ignored; a row with a campaign but no numbers yet counts as *unfinished* and is skipped until it
  is filled in; a row with a problem (not a date, text in a number column, negative numbers,
  Bounce larger than Sent, …) is rejected with a reason while all good rows still load.
- **Send time:** a Time of exactly 0:00:00 (what the sheet holds when no time was filled in) counts
  as "no time recorded". Those sends appear everywhere except the hour charts on the Timing page,
  which say how many were left out. The stored rows keep the sheet's original values.
- Uploads are processed one at a time, so two people uploading together cannot mix data.

### Columns

Recognised headers (case and spacing do not matter) are listed in
[ingest/column_map.yaml](ingest/column_map.yaml). Required: **Date**, **Campaign Name**, **Sent**.
Also used: Client, Domain, Segmentation Used, Time, Sender, Subject Line, Opens, Clicks, Unsubs,
Bounce, Abuses, Hour. Other columns (Open %, Click %, …) are ignored because the app calculates
the rates itself. If a header is renamed in the sheet, add the new name to `column_map.yaml` and
run `docker compose restart ingest`.

## 4. Dashboards

Every dashboard page has the same **filter bar**: date range (last 7 / 30 / 90 days, this month,
previous month, all data, or custom dates) and multi-select filters for client, campaign, domain,
segment and sender. Ranges are counted back from the latest date that has data. Filters are kept
in the address bar, so a filtered view can be bookmarked or shared, and they stay when you move
between pages. KPI cards compare with the previous period of the same length.

| Page | What you get |
|---|---|
| **Overview** | 12 KPI cards with change vs previous period and sparklines · daily volume with Open % and Click % · engagement funnel (Sent → Delivered → Opened → Clicked) · deliverability trend with the alert limit · health alerts · gauges for delivery, open and click-to-open rate · highlights (best campaign, worst domain, busiest day) · top campaigns · top domains · share by client · client → campaign treemap |
| **Campaigns** | Bubble chart (sent vs open rate, size = clicks) · daily sent and open rate of the top campaigns · best open rate, best click rate, highest bounce rate · top campaigns split by client · full table with every metric (sort, search, CSV) |
| **Campaign detail** | Click any campaign: KPIs, daily trend, funnel, deliverability, and breakdowns by domain, segment, subject line, sender and client, plus every individual send |
| **Domains** | Domain health (domains over a limit) · volume vs bounce rate bubble chart · bounce-rate trend of the top domains with the limit line · daily sent by domain · radar comparing the top 5 · highest bounce / best open rate · full table |
| **Domain detail** | Same layout as campaign detail, broken down by campaign, sender, client and segment |
| **Clients** (+ detail) | Share of volume · daily sent by client · engagement radar · open-rate trend · domain mix per client · full table |
| **Segments & subjects** | Segments: share, open and click rate, trend, table · Subject lines: best by open and click rate, full table · Senders: volume and performance |
| **Timing** | Weekday × hour heatmaps (open rate and volume) · by hour of day · by weekday · deliverability by weekday · best hour and best day |
| **All sends** | Every row of the sheet with current numbers (search, sort, CSV); download all filtered rows |
| **Upload & history** | Upload, result, history with downloads, last-upload age, rows and versions per date |

Click a bar, bubble or donut slice of a campaign, domain or client to open its detail page.
Light and dark mode: the moon/sun button in the top bar.

### Metrics

All rates are calculated on **Sent**, like the sheet, and always from totals (sum of opens ÷ sum
of sent), never as an average of percentages.

| Metric | Formula |
|---|---|
| Delivered | Sent − Bounce |
| Open % | Opens ÷ Sent |
| Click % | Clicks ÷ Sent |
| Click-to-open % (CTOR) | Clicks ÷ Opens |
| Unsub % / Bounce % / Abuse % | Unsubs / Bounces / Abuses ÷ Sent |
| Delivery % | Delivered ÷ Sent |

**Health alerts** flag domains and campaigns with at least 500 sent in the selected period whose
bounce rate is above **2 %**, abuse rate above **0.1 %** or unsub rate above **0.5 %** (change in
`.env`). Revenue is not part of the sheet yet and will be added later.

## 5. Settings (`.env`)

| Setting | Default | Meaning |
|---|---|---|
| `DASHBOARD_USERNAME` / `DASHBOARD_PASSWORD` | `admin` / `tww123` | The login. **Change the password before others can reach the server.** |
| `AUTH_SECRET` | random | Signs the login cookie (≥ 32 characters). Changing it signs everyone out. |
| `SESSION_HOURS` | `12` | How long a login lasts |
| `SECURE_COOKIES` | `false` | Set to `true` when the site is served over HTTPS |
| `WEB_PORT` | `3000` | Port of the dashboard on this machine |
| `DB_PORT_HOST` | `5433` | Database port on this machine (local access only) |
| `MAX_UPLOAD_MB` | `25` | Largest file accepted |
| `TZ` | `Asia/Kolkata` | Time zone for the dates and times shown on the dashboard (e.g. last upload, upload history) |
| `ALERT_BOUNCE_RATE` / `ALERT_ABUSE_RATE` / `ALERT_UNSUB_RATE` | `0.02` / `0.001` / `0.005` | Alert limits |
| `POSTGRES_PASSWORD`, `INGEST_DB_PASSWORD`, `WEB_DB_PASSWORD`, `INGEST_TOKEN` | random | Internal passwords (set once by `make setup`; changing database passwords later needs a fresh database) |

After changing `.env`: `docker compose up -d`.

## 6. Commands

| Command | Does |
|---|---|
| `make up` / `make down` | Start (and rebuild) / stop. Data is kept. |
| `make ps` / `make logs` | Status / live logs |
| `make demo` | Load the synthetic 60-day demo sheet |
| `make backup` | Database + all uploaded files into `backups/` |
| `make restore DB=backups/db_<stamp>.dump UP=backups/uploads_<stamp>.tgz` | Restore a backup (asks first) |
| `make test` | Upload-service tests (in the container) + web type check and unit tests |
| `make psql` | SQL prompt on the database |

Load a file from the command line instead of the browser:

```bash
docker compose cp "Daily report.xlsx" ingest:/tmp/sheet.xlsx
docker compose exec ingest python -m app.upload_file /tmp/sheet.xlsx "your name"
```

Backups: run `make backup` regularly (e.g. daily from cron) and copy the `backups/` folder to
another machine. Delete old backups from that folder when you no longer need them.

## 7. How it is built

```
browser ──► web (Next.js 16, port 3000) ──► PostgreSQL 16 (read-only user)
                 │  upload                      ▲
                 └──────► ingest (FastAPI + Polars, internal only) ──┘ writes
```

| Part | Technology | Folder |
|---|---|---|
| Web app | Next.js 16 (App Router, server components), React 19, TypeScript, Tailwind CSS 4, Apache ECharts 6, lucide icons, jose (signed session cookie), node-postgres | [web/](web/) |
| Upload service | Python 3.12, FastAPI, Polars + calamine (Excel), psycopg 3 | [ingest/](ingest/) |
| Database | PostgreSQL 16: `raw` (every version of every date), `ops` (uploads, rejected rows), `marts` (views with the latest version) | [ingest/app/schema.sql](ingest/app/schema.sql), [db/init/](db/init/) |

Security: every page and API needs the login cookie (httpOnly, signed, expires); login attempts
are rate-limited; the web app uses a **read-only** database user with a 30 s query limit; only the
upload service can write, and it accepts files only from the web app (shared token); the upload
service and database are not reachable from other machines; containers run as non-root users.

```
email-dashboard-nextjs/
├── docker-compose.yml   .env.example   Makefile   README.md   PLAN.md
├── db/init/01-roles.sh            database users and schemas
├── ingest/                        upload service
│   ├── app/ main.py (API) · service.py (upload flow) · sheet.py (tab/header detection)
│   │        rules.py (row checks) · store.py (versions) · schema.sql · upload_file.py (CLI)
│   ├── column_map.yaml            recognised column names
│   └── tests/                     pytest suite + synthetic sample sheets
├── web/                           Next.js app
│   └── src/ app/ (pages + API routes) · components/ (charts, tables, filters, KPI cards)
│            lib/ (queries, metrics, filters, auth) · proxy.ts (login gate)
├── scripts/ backup.sh · restore.sh
└── backups/
```

### Developing the web app

```bash
cd web && npm install
DB_HOST=localhost DB_PORT=5433 WEB_DB_PASSWORD=<from .env> AUTH_SECRET=<from .env> npm run dev
```

Dashboards work against the Docker database; uploading from `npm run dev` also needs the ingest
service reachable (`INGEST_URL`, `INGEST_TOKEN`). Checks: `npm run typecheck`, `npm test`,
`npm run build`. Upload-service tests: `make test-ingest`.

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| Page says it could not be loaded | `make ps` — all three containers should be *healthy*. `make logs` shows why one is not. |
| Port 3000 or 5433 already in use | Set `WEB_PORT` / `DB_PORT_HOST` in `.env`, then `docker compose up -d` |
| "No tab has the required columns…" | The file has no tab with Date, Campaign Name and Sent headers (or they were renamed — see *Columns*) |
| Many rows rejected with "Date is not a valid date" | Dates must be month/day/year (e.g. 9/2/2026) or real date cells |
| Forgot to upload for a few days | Just upload today's full sheet; all dates in it are brought up to date |
| Wrong file uploaded | Upload the correct sheet; every date it contains is replaced by its numbers |
| Start over with an empty database | `docker compose down -v` deletes **all** data and uploaded files (make a backup first), then `make up` |
