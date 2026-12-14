"""Entry point: python -m src.main  - load every file waiting in the inbox."""
import hashlib
import shutil
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

import psycopg

from . import settings as S
from .loader import ensure_tables, store_changed_dates
from .notify import send_summary
from .readers import SUPPORTED, load_config, read_file, standardise
from .schemas import DATE_COL, REQUIRED, type_and_validate


def file_kind(p: Path) -> str:
    return "revenue" if p.name.lower().startswith("revenue") else "sends"


def sha256(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def archive(p: Path, ok: bool, stamp: str) -> Path:
    """Move the file out of the inbox. The timestamp prefix keeps daily downloads
    that always have the same name from overwriting each other."""
    dest = S.PROCESSED / stamp[:4] / stamp[4:6] if ok else S.REJECTED
    dest.mkdir(parents=True, exist_ok=True)
    target, n = dest / f"{stamp}_{p.name}", 1
    while target.exists():  # same name uploaded twice within one second: never overwrite
        n += 1
        target = dest / f"{stamp}-{n}_{p.name}"
    shutil.move(str(p), target)
    return target


def process(conn: psycopg.Connection, p: Path, config: dict) -> dict:
    kind, stamp = file_kind(p), datetime.now().strftime("%Y%m%dT%H%M%S")
    digest = sha256(p)
    seen = conn.execute("SELECT id FROM ops.ingestion_log WHERE file_hash = %s "
                        "AND status IN ('success','partial')", (digest,)).fetchone()
    if seen:
        conn.execute("INSERT INTO ops.ingestion_log (file_name, file_hash, file_type, status, error, finished_at) "
                      "VALUES (%s, %s, %s, 'skipped', %s, now())",
                      (p.name, digest, kind, f"identical to load {seen[0]}"))
        conn.commit()
        archive(p, ok=True, stamp=stamp)
        return {"file": p.name, "status": "skipped", "reason": f"identical to load {seen[0]}"}

    log_id = conn.execute(
        "INSERT INTO ops.ingestion_log (file_name, file_hash, file_type, status) "
        "VALUES (%s, %s, %s, 'running') RETURNING id", (p.name, digest, kind)).fetchone()[0]
    conn.commit()
    try:
        df = standardise(read_file(p, kind, config), kind, config)
        missing = [c for c in REQUIRED[kind] if c not in df.columns]
        if missing:
            raise ValueError(f"missing required columns: {missing}")
        good, bad, skipped = type_and_validate(df, kind, config.get("settings"))
        with conn.transaction():
            dates, changed, stored = store_changed_dates(conn, good, kind, log_id, p.name)
        errors_file = None
        if bad.height:
            S.REJECTED.mkdir(parents=True, exist_ok=True)
            errors_file = S.REJECTED / f"{stamp}_{p.name}.errors.csv"
            bad.write_csv(errors_file)
        status = "partial" if bad.height else "success"
        dcol = DATE_COL[kind]
        dmin, dmax = (good[dcol].min(), good[dcol].max()) if good.height else (None, None)
        conn.execute(
            "UPDATE ops.ingestion_log SET status=%s, rows_total=%s, rows_valid=%s, rows_rejected=%s, "
            "rows_skipped=%s, rows_stored=%s, dates_in_file=%s, dates_changed=%s, min_date=%s, max_date=%s, "
            "errors_file=%s, finished_at=now() WHERE id=%s",
            (status, good.height + bad.height + skipped, good.height, bad.height, skipped, stored,
             dates, changed, dmin, dmax, errors_file.name if errors_file else None, log_id))
        conn.commit()
        archive(p, ok=True, stamp=stamp)
        result = {"file": p.name, "status": status, "valid_rows": good.height, "rejected_rows": bad.height,
                  "skipped_rows": skipped, "dates_in_file": dates, "dates_updated": changed}
        if bad.height:
            top = Counter(e for errs in bad["error"] for e in errs.split("; ")).most_common(5)
            result["top_errors"] = ", ".join(f"{e} ({n})" for e, n in top)
            result["errors_file"] = errors_file.name
        return result
    except Exception as e:  # noqa: BLE001 - any failure of one file must not stop the others
        conn.rollback()
        conn.execute("UPDATE ops.ingestion_log SET status='failed', error=%s, finished_at=now() WHERE id=%s",
                     (str(e)[:2000], log_id))
        conn.commit()
        archive(p, ok=False, stamp=stamp)
        return {"file": p.name, "status": "failed", "error": str(e)}


def main() -> int:
    S.INBOX.mkdir(parents=True, exist_ok=True)
    # oldest first, so the newest upload of the sheet is the one that ends up current
    files = sorted((f for f in S.INBOX.iterdir() if f.is_file() and f.suffix.lower() in SUPPORTED
                    and not f.name.startswith((".", "~$"))), key=lambda f: (f.stat().st_mtime, f.name))
    if not files:
        print("inbox is empty - nothing to load")
        return 0
    config = load_config(S.COLUMN_MAP)
    with psycopg.connect(S.db_dsn()) as conn:
        ensure_tables(conn)
        conn.commit()
        results = [process(conn, f, config) for f in files]
    for r in results:
        print(r)
    if any(r["status"] in ("failed", "partial") for r in results):
        send_summary(results)
    return 1 if any(r["status"] == "failed" for r in results) else 0


if __name__ == "__main__":
    sys.exit(main())
