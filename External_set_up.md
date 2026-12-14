# External Setup: what YOU must arrange outside the code

The code is complete and tested. The items below are accounts, machines, credentials and decisions
that code cannot create. **[A]** = needed on a laptop · **[B]** = needed for production / handover · **[C]** = optional.

---

## 1. Machine with Docker **[A]**

| Item | Requirement / how |
|---|---|
| OS | Ubuntu 22.04 / 24.04 (other Linux works) |
| Hardware | 8 GB RAM minimum (16 GB recommended), 30 GB free disk |
| Packages | `sudo apt update && sudo apt install -y git make curl ca-certificates gnupg python3` |
| Docker Engine 27+ and Compose v2 | Official apt repo: `curl -fsSL https://download.docker.com/linux/ubuntu/gpg \| sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg`, add the repo, `sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin`, then `sudo usermod -aG docker $USER`, **log out and back in**, and test with `docker run hello-world` |
| Internet | Needed for the first build (images, Python packages, dbt package). Daily runs need no internet, except the optional folder sync. |

Python on the host is only needed for `make bootstrap` (standard library only, no packages).

## 2. Secrets and settings in `.env` **[A]** (locally) / **[B]** (production: use different values)

```bash
cp .env.example .env && chmod 600 .env
openssl rand -base64 24      # for each *_PASSWORD
openssl rand -base64 42      # for SUPERSET_SECRET_KEY
id -u; id -g                 # for APP_UID / APP_GID
```

| Variable | Notes |
|---|---|
| `POSTGRES_ADMIN_PASSWORD`, `ETL_DB_PASSWORD`, `DBT_DB_PASSWORD`, `SUPERSET_RO_PASSWORD`, `SUPERSET_DB_PASSWORD` | Avoid `'` and `$`. `POSTGRES_ADMIN_USER` must not start with `pg_`. |
| `SUPERSET_SECRET_KEY` | Never change it after the first start. |
| `SUPERSET_ADMIN_USER / _PASSWORD / _EMAIL` | First Superset login. Change the password in Superset afterwards. |
| `SUPERSET_PUBLIC_URL` | `http://localhost:8088/` on a laptop, `https://analytics.yourcompany.com/` in production (used in emailed reports). |
| `APP_UID`, `APP_GID` | Owner of the project folder (`id -u` / `id -g`), so the pipeline can move files in `data/`. |
| `COMPOSE_FILE` | **Server only:** `docker-compose.yml:docker-compose.prod.yml`. |
| `SMTP_*`, `ALERT_*_RATE` | See §4. |
| `SYNC_REMOTE`, `BACKUP_REMOTE` | See §3 and §7. |
| `REVENUE_ENABLED` | Keep `false` until the revenue sheet is complete. |

The database users are created **only on the first start** with an empty database. To change their passwords later, either use `ALTER ROLE` or run `make reset CONFIRM=yes`. The reset deletes all data.

## 3. How the sheet reaches the server **[B]**: choose one

The platform loads files from `data/inbox/`. Someone (or something) must put the downloaded sheet there.

**The download (every option):** open the Google Sheet, select the data tab, then *File → Download → Microsoft Excel (.xlsx)*
(or *Comma-separated values (.csv)*, which downloads the open tab only). Keep any file name. Upload once a day, or as often as you like.

| Option | Set-up | Best for |
|---|---|---|
| **A. Shared folder + rclone (recommended)** | 1. Create a folder such as `EmailAnalytics/inbox` in Google Drive, OneDrive or SharePoint, and give the uploaders write access. 2. On the server: `sudo apt install -y rclone`, then `rclone config` → new remote (e.g. `company_drive`) → sign in. On a headless server, run `rclone authorize "drive"` on a laptop and paste the token. 3. In `.env`: `SYNC_REMOTE=company_drive:EmailAnalytics/inbox`. 4. Test: `rclone lsf company_drive:EmailAnalytics/inbox`. The cron script moves new files every 15 minutes. | Non-technical uploaders |
| **B. SFTP / WinSCP** | Give the uploader an SFTP login to the server, restricted to `/opt/email-analytics/data/inbox`. | One technical uploader |
| **C. Network share (Samba)** | Share `data/inbox` on the office network. | Server inside the office |

*Fully automatic option (later):* a Google service account with read access to the sheet could download it on a schedule. That is one more script plus a Google Cloud project. It is not built now because the agreed process is file upload.

## 4. Email (SMTP) **[B]**: failure mails, alerts, scheduled reports

Ask IT for an SMTP account, or use a transactional email service (Amazon SES, SendGrid, Brevo, Mailgun).

You need:
- host, port 587 (STARTTLS), username and password;
- a from address (e.g. `analytics@yourcompany.com`, verified with SPF/DKIM);
- recipients for `SMTP_TO` (comma-separated).

Put the values in `.env` and decide the alert thresholds:
- `ALERT_BOUNCE_RATE` (default 0.02 = 2%)
- `ALERT_ABUSE_RATE` (default 0.001 = 0.1%)
- `ALERT_UNSUB_RATE` (default 0.005 = 0.5%)

Then run `docker compose up -d` and `make bootstrap`. This creates 4 alerts and 2 scheduled reports.

## 5. Production server **[B]**

| Item | Detail |
|---|---|
| VM | Ubuntu 24.04, **2 vCPU / 8 GB RAM / 60 GB SSD** is plenty for this sheet (tens of thousands of rows a year). Any cloud provider or on-prem. |
| DNS | A record `analytics.yourcompany.com` → server IP (for HTTPS). On VPN-only: internal DNS + internal certificate. |
| Firewall | Only **22, 80, 443** open. Postgres and Superset are bound to `127.0.0.1` by the compose file. |
| User | `deploy` user in the `sudo` and `docker` groups, SSH-key login only. |
| Time zone | `sudo timedatectl set-timezone Asia/Kolkata` (reports and alerts use IST; change `REPORT_TIMEZONE` otherwise). |
| HTTPS | nginx + certbot. The commands are in running_process.md §10. |
| Cron | `sync_and_load.sh` every 15 min, `backup.sh` nightly. The lines are in running_process.md §10. |

## 6. GitHub **[B]** (CI/CD; optional for local use)

1. Create a private repository and push this folder. `.env`, `data/` and `backups/` are git-ignored.
2. Protect `main`: pull request required and CI must pass.
3. Add the Actions secrets `SERVER_HOST`, `SERVER_USER` (`deploy`) and `SERVER_SSH_KEY`. CI runs the tests on every push, and `deploy.yml` deploys to the server after CI passes on `main`.

## 7. Monitoring and backups **[B]**

* Free uptime monitor (UptimeRobot / Better Stack) on `https://analytics.yourcompany.com/health`.
* Off-server backups: set `BACKUP_REMOTE=company_drive:EmailAnalytics/backups` (any rclone destination).
* **Test a restore once a month** (running_process.md §11).

## 8. People and decisions **[A/B]**

| Decision | Default in the code | Where to change |
|---|---|---|
| Who uploads the sheet, and when | Any time; loaded within 15 minutes | Process only |
| Who gets dashboard access | Admin only | Superset users (running_process.md §5) |
| Who receives failure mails, alerts and reports | `SMTP_TO` | `.env`, then `make bootstrap` |
| Alert thresholds | bounce 2%, abuse 0.1%, unsub 0.5% | `.env`, then `make bootstrap` |
| Revenue sheet owner, and when it is complete | Off | `REVENUE_ENABLED` (running_process.md §9) |

## 9. Optional **[C]**

* Google / Microsoft single sign-on for Superset: register an OAuth app, then set `AUTH_TYPE = AUTH_OAUTH` + `OAUTH_PROVIDERS` in `superset/superset_config.py`.
* A staging copy of the stack, to try changes before production.

## 10. Checklist

- [ ] Docker + Compose installed, `docker run hello-world` works
- [ ] `.env` created with strong secrets, `APP_UID`/`APP_GID` set, `chmod 600`
- [ ] Upload route chosen (shared folder + `SYNC_REMOTE`, SFTP, or share) and tested with one file
- [ ] SMTP account and recipients set; thresholds agreed; `make bootstrap` run again *(production)*
- [ ] VM, DNS, firewall, `deploy` user, HTTPS, `COMPOSE_FILE` set *(production)*
- [ ] Cron lines installed (sync every 15 min, nightly backup) *(production)*
- [ ] GitHub repository, branch protection and secrets *(production)*
- [ ] Uptime monitor, `BACKUP_REMOTE`, first test restore *(production)*
- [ ] Superset admin password changed; viewer accounts created (Gamma + Email Analytics Viewer)
