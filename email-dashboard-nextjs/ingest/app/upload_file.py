"""Load a sheet from the command line, exactly like an upload from the dashboard.

    docker compose cp "My sheet.xlsx" ingest:/tmp/sheet.xlsx
    docker compose exec ingest python -m app.upload_file /tmp/sheet.xlsx "your name"
"""

import json
import shutil
import sys
import tempfile
from pathlib import Path

import psycopg

from app import config
from app.service import process
from app.store import apply_schema


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    src = Path(argv[1])
    if not src.is_file():
        print(f"File not found: {src}")
        return 2
    if src.suffix.lower() not in config.SUPPORTED:
        print("Please use an .xlsx, .xls, .xlsm or .csv file")
        return 2
    with psycopg.connect(config.db_conninfo()) as conn:
        apply_schema(conn)
    tmp_dir = config.upload_dir() / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=tmp_dir, suffix=src.suffix.lower(), delete=False) as out:
        tmp = Path(out.name)
    shutil.copyfile(src, tmp)  # process() moves the temp copy into the archive; the original stays
    try:
        result = process(tmp, src.name, argv[2] if len(argv) > 2 else "command line")
    finally:
        tmp.unlink(missing_ok=True)
    print(json.dumps(result, indent=2, default=str))
    return 0 if result["status"] in ("success", "partial", "skipped") else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
