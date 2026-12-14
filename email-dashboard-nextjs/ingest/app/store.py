"""Database writes: schema, per-date versioning, upload records, rejected rows."""
import hashlib
import io
import json
from datetime import date

import polars as pl
import psycopg

from .config import APP_DIR

SEND_COLUMNS = ["upload_id", "row_num", "send_date", "client", "campaign_name", "domain", "segment",
                "send_time", "sender", "subject_line", "sent", "opens", "clicks", "unsubs",
                "bounces", "abuses", "hour"]
CONTENT = [c for c in SEND_COLUMNS if c not in ("upload_id", "row_num")]
LOCK_ID = 7_340_001          # one upload at a time (pg advisory lock)


def apply_schema(conn: psycopg.Connection) -> None:
    conn.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK_ID + 1,))   # several workers start together
    conn.execute((APP_DIR / "schema.sql").read_text())
    conn.commit()


def date_fingerprints(good: pl.DataFrame) -> dict[date, tuple[str, int]]:
    """Content hash and row count per date. Row order and row position do not matter, so
    re-sorting the sheet or inserting rows above does not create a new version."""
    cols = [c for c in CONTENT if c in good.columns]
    out = {}
    for (d,), g in good.group_by("send_date"):
        body = g.select(cols).sort(cols, nulls_last=True).write_csv()
        out[d] = (hashlib.sha256(body.encode()).hexdigest(), g.height)
    return out


def current_fingerprints(conn: psycopg.Connection) -> dict[date, str]:
    rows = conn.execute("SELECT DISTINCT ON (data_date) data_date, content_hash FROM raw.date_versions "
                        "ORDER BY data_date, upload_id DESC").fetchall()
    return dict(rows)


def store_changed_dates(conn: psycopg.Connection, good: pl.DataFrame, upload_id: int) -> tuple[int, int, int]:
    """Write only the dates whose rows differ from their current version.
    Returns (dates in file, dates changed, rows stored). The caller owns the transaction."""
    fps = date_fingerprints(good)
    current = current_fingerprints(conn)
    changed = sorted(d for d, (h, _) in fps.items() if current.get(d) != h)
    if not changed:
        return len(fps), 0, 0
    rows = good.filter(pl.col("send_date").is_in(changed)).with_columns(upload_id=pl.lit(upload_id, pl.Int64))
    for c in SEND_COLUMNS:
        if c not in rows.columns:
            rows = rows.with_columns(pl.lit(None).alias(c))
    rows = rows.select(SEND_COLUMNS)
    buf = io.BytesIO()
    rows.write_csv(buf)
    with conn.cursor() as cur:
        copy_sql = f"COPY raw.email_sends ({', '.join(SEND_COLUMNS)}) FROM STDIN WITH (FORMAT csv, HEADER true)"
        with cur.copy(copy_sql) as cp:
            cp.write(buf.getvalue())
        cur.executemany("INSERT INTO raw.date_versions (data_date, upload_id, content_hash, row_count) "
                        "VALUES (%s, %s, %s, %s)", [(d, upload_id, fps[d][0], fps[d][1]) for d in changed])
    return len(fps), len(changed), rows.height


def store_rejected(conn: psycopg.Connection, bad: pl.DataFrame, upload_id: int) -> None:
    if bad.is_empty():
        return
    records = []
    for r in bad.iter_rows(named=True):
        data = {k: v for k, v in r.items() if k not in ("row_num", "error")}
        records.append((upload_id, r["row_num"], r["error"], json.dumps(data, default=str)))
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO ops.rejected_rows (upload_id, row_num, error, data) VALUES (%s, %s, %s, %s)",
                        records)


def start_upload(conn, file_name: str, file_hash: str, size: int, user: str | None) -> int:
    return conn.execute("INSERT INTO ops.uploads (file_name, file_hash, file_size, status, uploaded_by) "
                        "VALUES (%s, %s, %s, 'processing', %s) RETURNING id",
                        (file_name, file_hash, size, user)).fetchone()[0]


def finish_upload(conn, upload_id: int, **fields) -> None:
    cols = ", ".join(f"{k} = %({k})s" for k in fields)
    conn.execute(f"UPDATE ops.uploads SET {cols}, finished_at = now() WHERE id = %(id)s", {**fields, "id": upload_id})
