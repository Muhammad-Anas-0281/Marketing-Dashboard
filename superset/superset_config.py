import os

from celery.schedules import crontab

SECRET_KEY = os.environ["SUPERSET_SECRET_KEY"]          # openssl rand -base64 42
SQLALCHEMY_DATABASE_URI = (
    f"postgresql+psycopg2://superset_app:{os.environ['SUPERSET_DB_PASSWORD']}"
    f"@db:5432/superset_meta"
)
REDIS_URL = "redis://redis:6379"

CACHE_CONFIG = {
    "CACHE_TYPE": "RedisCache",
    "CACHE_DEFAULT_TIMEOUT": 60 * 60 * 24,
    "CACHE_KEY_PREFIX": "superset_",
    "CACHE_REDIS_URL": f"{REDIS_URL}/1",
}
# Chart data is cached for 10 minutes only, so a new upload of the sheet shows up quickly.
DATA_CACHE_CONFIG = {**CACHE_CONFIG, "CACHE_KEY_PREFIX": "superset_data_", "CACHE_DEFAULT_TIMEOUT": 600}

# Lets superset/bootstrap_superset.py create the "Email Analytics Viewer" role.
FAB_ADD_SECURITY_API = True

FEATURE_FLAGS = {
    "ALERT_REPORTS": True,
    "DASHBOARD_CROSS_FILTERS": True,
    "DRILL_TO_DETAIL": True,
}


class CeleryConfig:
    broker_url = f"{REDIS_URL}/0"
    result_backend = f"{REDIS_URL}/0"
    imports = ("superset.sql_lab", "superset.tasks.scheduler")
    worker_prefetch_multiplier = 1
    task_acks_late = False
    beat_schedule = {
        "reports.scheduler": {"task": "reports.scheduler", "schedule": crontab(minute="*", hour="*")},
        "reports.prune_log": {"task": "reports.prune_log", "schedule": crontab(minute=0, hour=0)},
    }


CELERY_CONFIG = CeleryConfig

# Email for alerts and reports
SMTP_HOST = os.getenv("SMTP_HOST")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_STARTTLS, SMTP_SSL = True, False
SMTP_USER = os.getenv("SMTP_USER")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD")
SMTP_MAIL_FROM = os.getenv("SMTP_FROM")
ALERT_REPORTS_NOTIFICATION_DRY_RUN = False

# Headless browser for report screenshots
WEBDRIVER_TYPE = "chrome"
WEBDRIVER_OPTION_ARGS = ["--headless", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"]
WEBDRIVER_BASEURL = "http://superset:8088/"
WEBDRIVER_BASEURL_USER_FRIENDLY = os.getenv("SUPERSET_PUBLIC_URL", "http://localhost:8088/")

# Behind Nginx in production
ENABLE_PROXY_FIX = True
SUPERSET_WEBSERVER_TIMEOUT = 120
ROW_LIMIT = 50000
