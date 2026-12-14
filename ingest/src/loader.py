"""Database writes: table creation, per-date versioning and bulk COPY."""
import hashlib
import io
from datetime import date

import polars as pl
import psycopg

from . import settings as S
from .schemas import DATE_COL

TABLE = {"sends": "raw.email_sends", "revenue": "raw.revenue"}
COLUMNS = {
    "sends": ["load_id", "row_num", "send_date", "client", "campaign_name", "domain", "segment",
              "send_time", "sender", "subject_line", "sent", "opens", "clicks", "unsubs",
              "bounces", "abuses", "hour", "source_file"],
    "revenue": ["load_id", "row_num", "campaign_name", "revenue_date", "revenue", "orders", "cost",
                "currency", "source_file"],
}


def ensure_tables(conn: psycopg.Connection) -> None:
    conn.execute(S.DDL_FILE.read_text())


def date_fingerprints(good: pl.DataFrame, kind: str) -> dict[date, tuple[str, int]]:
    """Content hash and row count of every date in the file. Row order and row
    position do not matter, so re-sorting the sheet does not create a new version."""
    date_col = DATE_COL[kind]
    cols = [c for c in COLUMNS[kind] if c in good.columns and c not in ("load_id", "row_num", "source_file")]
    out = {}
    for (d,), g in good.group_by(date_col):
        body = g.select(cols).sort(cols, nulls_last=True).write_csv()
        out[d] = (hashlib.sha256(body.encode()).hexdigest(), g.height)
    return out


def latest_fingerprints(conn: psycopg.Connection, kind: str) -> dict[date, str]:
    rows = conn.execute(
        "SELECT DISTINCT ON (data_date) data_date, content_hash FROM raw.date_versions "
        "WHERE kind = %s ORDER BY data_date, load_id DESC", (kind,)).fetchall()
    return dict(rows)


def store_changed_dates(conn: psycopg.Connection, good: pl.DataFrame, kind: str, load_id: int,
                        source_file: str) -> tuple[int, int, int]:
    """Write only the dates whose content differs from their latest stored version.
    Returns (dates in file, dates changed, rows stored). Caller owns the transaction."""
    fps = date_fingerprints(good, kind)
    current = latest_fingerprints(conn, kind)
    changed = [d for d, (h, _) in fps.items() if current.get(d) != h]
    if not changed:
        return len(fps), 0, 0
    rows = (good.filter(pl.col(DATE_COL[kind]).is_in(changed))
            .with_columns(load_id=pl.lit(load_id, pl.Int64), source_file=pl.lit(source_file)))
    for c in COLUMNS[kind]:
        if c not in rows.columns:
            rows = rows.with_columns(pl.lit(None).alias(c))
    rows = rows.select(COLUMNS[kind])
    col_list = ", ".join(COLUMNS[kind])
    with conn.cursor() as cur:
        for part in rows.iter_slices(n_rows=S.CHUNK_ROWS):
            buf = io.BytesIO()
            part.write_csv(buf)
            with cur.copy(f"COPY {TABLE[kind]} ({col_list}) FROM STDIN WITH (FORMAT csv, HEADER true)") as cp:
                cp.write(buf.getvalue())
        cur.executemany(
            "INSERT INTO raw.date_versions (kind, data_date, load_id, content_hash, row_count) "
            "VALUES (%s, %s, %s, %s, %s)",
            [(kind, d, load_id, fps[d][0], fps[d][1]) for d in changed])
    return len(fps), len(changed), rows.height
