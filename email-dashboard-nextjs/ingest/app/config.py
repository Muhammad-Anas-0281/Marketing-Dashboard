"""Settings from environment variables (read when used, so tests can override them)."""
import os
from pathlib import Path

import yaml

APP_DIR = Path(__file__).resolve().parent
SUPPORTED = (".xlsx", ".xlsm", ".xls", ".csv")


def upload_dir() -> Path:
    return Path(os.getenv("UPLOAD_DIR", "/data/uploads"))


def max_upload_bytes() -> int:
    return int(os.getenv("MAX_UPLOAD_MB", "25")) * 1024 * 1024


def ingest_token() -> str:
    return os.getenv("INGEST_TOKEN", "")


def column_map() -> dict:
    path = Path(os.getenv("COLUMN_MAP", APP_DIR.parent / "column_map.yaml"))
    return yaml.safe_load(path.read_text())


def db_conninfo() -> str:
    return (f"host={os.getenv('DB_HOST', 'db')} port={os.getenv('DB_PORT', '5432')} "
            f"dbname={os.getenv('DB_NAME', 'email_analytics')} user={os.getenv('INGEST_DB_USER', 'ingest_user')} "
            f"password={os.environ['INGEST_DB_PASSWORD']} application_name=ingest")
