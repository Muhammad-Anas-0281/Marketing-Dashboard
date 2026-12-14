import os
from pathlib import Path

DATA_DIR = Path(os.getenv("DATA_DIR", "/data"))
INBOX, PROCESSED, REJECTED = DATA_DIR / "inbox", DATA_DIR / "processed", DATA_DIR / "rejected"
COLUMN_MAP = Path(os.getenv("COLUMN_MAP", "/app/config/column_map.yaml"))
DDL_FILE = Path(os.getenv("DDL_FILE", "/app/sql/raw_tables.sql"))
CHUNK_ROWS = int(os.getenv("CHUNK_ROWS", "500000"))
SMTP = {k: os.getenv(f"SMTP_{k.upper()}") for k in ("host", "port", "user", "password", "from", "to")}


def db_dsn() -> str:
    return (
        f"host={os.environ['DB_HOST']} port={os.getenv('DB_PORT', '5432')} "
        f"dbname={os.environ['DB_NAME']} user={os.environ['ETL_DB_USER']} "
        f"password={os.environ['ETL_DB_PASSWORD']}"
    )
