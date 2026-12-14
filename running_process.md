# Running Process: from setup to a running platform

Do the External_set_up.md items marked **[A]** first (Docker and `.env`). All commands run from the project folder.

## 1. First start

```bash
make build          # builds the pipeline + Superset images (first time: a few minutes)
make up             # starts Postgres, Redis, Superset (+ worker, scheduler)
make ps             # all services "running"/"healthy"; Superset needs ~1 min the first time
```

Superset is at <http://localhost:8088> and the login is `SUPERSET_ADMIN_USER` / `_PASSWORD` from `.env`.

## 2. Load the sheet for the first time

1. In the Google Sheet: *File → Download → Microsoft Excel (.xlsx)* (or CSV of the data tab).
2. Copy the file into `data/inbox/` (any name).
3. Load it:

```bash
make load
```

The output is one line per file, then the model build:

```
{'file': 'Campaign Report.xlsx', 'status': 'success', 'valid_rows': 35, 'rejected_rows': 0,
 'skipped_rows': 0, 'dates_in_file': 1, 'dates_updated': 1}
Done. PASS=22 WARN=0 ERROR=0
```

| Status | Meaning |
|---|---|
| `success` | All rows loaded |
| `partial` | Some rows had problems. They are listed with their reasons in `data/rejected/<time>_<file>.errors.csv`; all other rows loaded. |
| `skipped` | The file is identical to an earlier upload, so nothing changed |
| `failed` | The file could not be read (e.g. no tab with the required columns). It is moved to `data/rejected/` with the error. |

Loaded files are archived in `data/processed/YYYY/MM/` with a time prefix, so files that always have the same name never overwrite each other.

*No real file at hand?* Use the samples instead:
`cp ingest/tests/fixtures/sheet_export_day1.xlsx data/inbox/ && make load`.
It shows `partial` with 1 rejected and 1 unfinished row, on purpose.

## 3. Create the dashboard (once)

```bash
make bootstrap
```

This creates the database connection, 6 datasets, 17 saved metrics, 29 charts, the dashboard with
5 tabs and 7 filters, and the role **Email Analytics Viewer**. If SMTP is configured, it also creates the alerts and reports.
It is safe to run again: objects are updated, not duplicated. Run it again after changing thresholds or SMTP.

Open: <http://localhost:8088/superset/dashboard/email-analytics/>

* **Campaigns tab:** every campaign with Sent, Delivered, Opens, Open %, Clicks, Click %, Click-to-open %,
  Unsubs, Unsub %, Bounces, Bounce %, Abuses, Abuse %. Pick a campaign in the *Campaign* filter, or click its row,
  to see its domains, segments, subject lines and daily trend.
* **Domains tab:** the same per sending domain, plus "Domains over a threshold" and daily bounce/abuse/unsub.
  Pick a domain to see the campaigns and senders sent through it.
* **Data quality tab:** every upload, and which upload last changed each date.

## 4. Daily operation

| Who | What |
|---|---|
| Uploader (1 min) | Download the sheet and drop it into the shared folder (or `data/inbox`). Do it any time and as often as needed. |
| Automation | Every 15 min `scripts/sync_and_load.sh` takes new files, loads them, rebuilds the models and emails on problems. With an empty inbox it does nothing. Dashboards show new numbers within about 10 minutes (chart cache). |
| Anyone (weekly) | Data quality tab: any `partial`/`failed` uploads? Is "Hours since last successful upload" below 26? |

What happens on a re-upload of the same sheet with new numbers:

* Every date in the new file **replaces** that date's previous numbers. Opens/clicks that grew show the new totals, with no double counting.
* Dates whose rows are unchanged are not stored again. Dates that are no longer in the sheet keep their last values.
* A row that was "unfinished" yesterday (no numbers yet) and is filled in today simply appears.
* A row rejected yesterday that is fixed in the sheet loads with the next upload.

Common tasks:

| Task | How |
|---|---|
| Rows rejected | Open `data/rejected/…errors.csv`. Each row has its reason, e.g. `bounces > sent` or `send_date is not a valid date (expected month/day/year)`. Fix the sheet, upload again. |
| Load now instead of waiting | `make load` |
| Sheet got a renamed/new header spelling | Add the spelling to `ingest/config/column_map.yaml`, then `make load`. No rebuild is needed. |
| Change thresholds / recipients | Edit `.env`, then `docker compose up -d && make bootstrap` |
| Add a chart | Build it in Superset (Charts → +, dataset `fct_email_sends`, use the saved metrics), add it to the dashboard, then `make export` to keep a copy in Git |
| Reload an already-loaded identical file | `make psql`, `DELETE FROM ops.ingestion_log WHERE file_name = '…';`, put the file back, `make load` |

## 5. Users and access

Superset → *Settings → List Users → +*

| Person | Roles |
|---|---|
| Viewer (managers, clients) | **Gamma** + **Email Analytics Viewer**: sees and filters the dashboard, cannot change it |
| Analyst | **Alpha** + **Email Analytics Viewer**: can also build charts |
| Administrator | **Admin** |

Change the admin password: *Settings → Info → Reset my password*.

## 6. Alerts and scheduled reports

With `SMTP_HOST` and `SMTP_TO` set in `.env` (then `docker compose up -d && make bootstrap`):

| Name | When (IST) | Fires when |
|---|---|---|
| Domain bounce rate above threshold | daily 10:00 | Any domain with ≥ 500 sent yesterday or today has Bounce % > `ALERT_BOUNCE_RATE` |
| Domain abuse rate above threshold | daily 10:00 | the same for Abuse % > `ALERT_ABUSE_RATE` |
| Campaign unsubscribe rate above threshold | daily 10:00 | Any campaign with Unsub % > `ALERT_UNSUB_RATE` |
| No sheet uploaded for 26 hours | daily 10:30 | The last successful upload is older than 26 h |
| Daily email performance | daily 09:30 | Dashboard screenshot by email |
| Weekly email review | Mon 09:00 | Dashboard screenshot by email |

Manage them in Superset under *Settings → Alerts & reports*. Pipeline failures are also emailed directly by the pipeline.

## 7. Tests

```bash
make test           # 19 unit tests, inside Docker
```

The database tests run in CI. They cover: day-1 load, day-2 re-upload replaces numbers, identical file skipped,
and wrong layout fails cleanly. CI then runs a full load plus `dbt build`. Every load also runs 22 dbt data tests,
e.g. bounces ≤ sent, no negative counts, one row per send, unique campaigns/domains/dates.

**Before go-live, reconcile with the sheet.** Pick 3 campaigns and 3 domains for one date. Filter the dashboard to them
and compare Sent, Opens, Clicks, Bounce and the % columns with the sheet. Counts must match exactly, and rates to 2 decimals.
The sample of 35 real rows matched exactly.

## 8. Changing the data without code

* New header spellings → `ingest/config/column_map.yaml`.
* A different tab name → it is found automatically by its headers. To force one tab, set `settings.sheet_name`.
* Different date style → `settings.date_formats` (default month/day/year).

## 9. Revenue (when the revenue sheet is complete)

1. The revenue file needs these columns: Date, Campaign Name, Revenue (optional: Orders, Cost, Currency).
   The file name must start with `revenue` (e.g. `revenue_sheet.xlsx`).
2. In `.env`, set `REVENUE_ENABLED=true`. Then run `docker compose up -d`.
3. Drop the file in the inbox, then run `make load` and `make bootstrap`. This builds `fct_campaign_daily`, which holds email results plus revenue per campaign and day.
   It also builds `rpt_unmatched_revenue` (revenue whose campaign name matches no email campaign) and adds the revenue
   datasets with the metrics revenue/click, revenue per 1,000 emails, conversion %, AOV and ROI.
   Build the revenue charts on those datasets.

Re-uploads work the same as for the email sheet: the latest upload of each date wins.

## 10. Production deployment (one Ubuntu VM)

```bash
sudo timedatectl set-timezone Asia/Kolkata
sudo adduser --disabled-password deploy && sudo usermod -aG sudo,docker deploy
# install Docker (External_set_up.md §1), then:
sudo apt install -y nginx certbot python3-certbot-nginx rclone ufw fail2ban unattended-upgrades
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

sudo mkdir -p /opt/email-analytics && sudo chown deploy:deploy /opt/email-analytics
sudo -iu deploy
git clone <your-repo-url> /opt/email-analytics && cd /opt/email-analytics
cp .env.example .env && nano .env    # production secrets; COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
                                     # SUPERSET_PUBLIC_URL=https://analytics.yourcompany.com/ ; APP_UID/APP_GID = id -u / id -g
chmod 600 .env && mkdir -p logs backups
make build && make up
# first file into data/inbox, then:
make load && make bootstrap
crontab -e
```

Crontab for `deploy`:

```
*/15 * * * * /opt/email-analytics/scripts/sync_and_load.sh >> /opt/email-analytics/logs/load.log 2>&1
0 2 * * *    /opt/email-analytics/scripts/backup.sh        >> /opt/email-analytics/logs/backup.log 2>&1
0 3 * * 0    docker image prune -f                          >> /opt/email-analytics/logs/maintenance.log 2>&1
```

HTTPS:

```bash
sudo cp nginx/analytics.conf /etc/nginx/sites-available/analytics.conf   # set server_name first
sudo ln -s /etc/nginx/sites-available/analytics.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d analytics.yourcompany.com --redirect -m it@yourcompany.com --agree-tos
```

Log rotation: create `/etc/logrotate.d/email-analytics` with
`/opt/email-analytics/logs/*.log { weekly rotate 8 compress missingok notifempty }`.

Updates: merging to `main` triggers `deploy.yml`. It pulls, builds, restarts and runs `make bootstrap` on the server.
Or update manually: `make deploy && make bootstrap`.

## 11. Backups and restore

`scripts/backup.sh` dumps the analytics database and Superset's settings (dashboards, users) nightly into `backups/`.
It keeps 14 days, and copies to `BACKUP_REMOTE` if that is set. Restore:

```bash
set -a; . ./.env; set +a
docker compose exec -T db pg_restore -U "$POSTGRES_ADMIN_USER" -d analytics --clean --if-exists < backups/analytics_YYYY-MM-DD.dump
docker compose exec -T db pg_restore -U "$POSTGRES_ADMIN_USER" -d superset_meta --clean --if-exists < backups/superset_meta_YYYY-MM-DD.dump
```

The original files are also kept in `data/processed/`. Moving them back to `data/inbox/` in date order rebuilds everything.

## 12. Troubleshooting

| Symptom | Fix |
|---|---|
| `failed`: "no tab with the required columns" | The file has no tab with Date, Campaign Name and Sent headers. Download the right tab, or add the header spelling to `column_map.yaml` |
| Many rows rejected | Read `data/rejected/…errors.csv`; each row has its reason |
| Dates wrong by day/month | The sheet must use month/day/year; check `settings.date_formats` |
| Dashboard shows old numbers | Check the Data quality tab, and `tail logs/load.log`. On the dashboard: ⋮ → *Refresh dashboard* |
| `make bootstrap`: "table not found" | Run `make load` with at least one file first |
| `Permission denied` moving files in `data/` | `APP_UID`/`APP_GID` in `.env` must match the folder owner (`ls -ln data`) |
| Superset 502 / not loading | `make ps`; `docker compose logs superset --tail 100`; `make up` |
| Alerts/reports not arriving | `docker compose logs superset-worker`; check SMTP values; *Alerts & reports → log* |
| Postgres restarts on first boot | A password contains `'` or `$`, or the admin user starts with `pg_`. Fix `.env`, then `make reset CONFIRM=yes` (deletes data) |

## 13. Reset (development only)

`make reset CONFIRM=yes` deletes the database, Superset settings and all files in `data/`. Then follow §1–§3.
