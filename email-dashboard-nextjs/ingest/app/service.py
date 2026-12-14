"""Process one uploaded file: read, check, store the changed dates, record everything."""
import hashlib
import shutil
import uuid
from collections import Counter
from datetime import datetime
from pathlib import Path

import psycopg

from . import config, store
from .rules import check_rows
from .sheet import read_sheet, standardise


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def safe_name(name: str) -> str:
    base = Path(name).name.strip() or "upload"
    return "".join(ch if ch.isalnum() or ch in " ._-()'" else "_" for ch in base)[:150]


def archive(tmp: Path, upload_id: int, name: str) -> str:
    """Keep the uploaded file forever: UPLOAD_DIR/YYYY/MM/<upload id>_<name>."""
    rel = Path(datetime.now().strftime("%Y/%m")) / f"{upload_id}_{safe_name(name)}"
    dest = config.upload_dir() / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists():  # never overwrite a kept file
        dest = dest.with_name(f"{dest.stem}_{uuid.uuid4().hex[:6]}{dest.suffix}")
        rel = dest.relative_to(config.upload_dir())
    shutil.move(str(tmp), dest)
    dest.chmod(0o644)  # temp files are created 0600; the web app (another user) must be able to read it
    return str(rel)


def _n(count: int, word: str) -> str:
    return f"{count:,} {word}{'' if count == 1 else 's'}"


def top_errors(bad, limit: int = 5) -> list[dict]:
    if bad.is_empty():
        return []
    counts = Counter(e for errs in bad["error"].to_list() for e in errs.split("; "))
    return [{"error": e, "rows": n} for e, n in counts.most_common(limit)]


def process(tmp: Path, file_name: str, uploaded_by: str | None = None) -> dict:
    """Returns a summary for the person who uploaded the file. Uploads are processed one
    at a time (advisory lock), so two people uploading together cannot mix versions."""
    cfg = config.column_map()
    digest, size = sha256(tmp), tmp.stat().st_size
    with psycopg.connect(config.db_conninfo()) as conn:
        conn.execute("SELECT pg_advisory_lock(%s)", (store.LOCK_ID,))
        try:
            return _process_locked(conn, cfg, tmp, file_name, digest, size, uploaded_by)
        finally:
            conn.rollback()
            conn.execute("SELECT pg_advisory_unlock(%s)", (store.LOCK_ID,))
            conn.commit()


def _process_locked(conn, cfg, tmp, file_name, digest, size, uploaded_by) -> dict:
    upload_id = store.start_upload(conn, file_name, digest, size, uploaded_by)
    conn.commit()
    base = {"upload_id": upload_id, "file_name": file_name}

    seen = conn.execute("SELECT id FROM ops.uploads WHERE file_hash = %s AND status IN ('success','partial')",
                        (digest,)).fetchone()
    if seen:
        msg = f"Identical to upload #{seen[0]} - nothing changed."
        store.finish_upload(conn, upload_id, status="skipped", message=msg, duplicate_of=seen[0],
                            stored_path=archive(tmp, upload_id, file_name))
        conn.commit()
        return {**base, "status": "skipped", "message": msg, "duplicate_of": seen[0]}

    try:
        sheet = read_sheet(tmp, cfg)
        checked = check_rows(standardise(sheet.rows, cfg), cfg, first_row=sheet.header_row + 1)
    except Exception as e:  # unreadable file, wrong layout: record it, never crash
        conn.rollback()
        msg = str(e) if isinstance(e, ValueError) else f"The file could not be read ({type(e).__name__}: {e})"
        store.finish_upload(conn, upload_id, status="failed", message=msg,
                            stored_path=archive(tmp, upload_id, file_name))
        conn.commit()
        return {**base, "status": "failed", "message": msg}

    good, bad = checked.good, checked.bad
    if good.is_empty():
        status = "failed"
        msg = "No row could be loaded." if checked.total else "The tab has headers but no data rows."
        dates_in, changed, stored = 0, 0, 0
    else:
        dates_in, changed, stored = store.store_changed_dates(conn, good, upload_id)
        status = "partial" if bad.height else "success"
        msg = (f"{_n(good.height, 'row')} loaded; {changed} of {_n(dates_in, 'date')} had changes"
               + (f"; {_n(bad.height, 'row')} rejected" if bad.height else "") + ".")
    store.store_rejected(conn, bad, upload_id)
    errors = top_errors(bad)
    min_d = good["send_date"].min() if not good.is_empty() else None
    max_d = good["send_date"].max() if not good.is_empty() else None
    store.finish_upload(conn, upload_id, status=status, message=msg, tab_name=sheet.tab,
                        rows_total=checked.total, rows_valid=good.height, rows_rejected=bad.height,
                        rows_skipped=checked.unfinished, rows_stored=stored, dates_in_file=dates_in,
                        dates_changed=changed, min_date=min_d, max_date=max_d,
                        stored_path=archive(tmp, upload_id, file_name))
    conn.commit()
    return {**base, "status": status, "message": msg, "tab": sheet.tab, "rows_total": checked.total,
            "rows_valid": good.height, "rows_rejected": bad.height, "rows_unfinished": checked.unfinished,
            "rows_stored": stored, "dates_in_file": dates_in, "dates_changed": changed,
            "min_date": str(min_d) if min_d else None, "max_date": str(max_d) if max_d else None,
            "top_errors": errors}
