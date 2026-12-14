"""HTTP API of the ingest service. Only the web app calls it (internal network + token)."""
import logging
import secrets
import tempfile
import time
from contextlib import asynccontextmanager
from pathlib import Path

import psycopg
from fastapi import FastAPI, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from . import config, store
from .service import process

log = logging.getLogger("ingest")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    for attempt in range(30):                      # wait for the database on first start
        try:
            with psycopg.connect(config.db_conninfo()) as conn:
                store.apply_schema(conn)
            break
        except psycopg.OperationalError as e:
            log.warning("database not ready (%s), retrying", e)
            time.sleep(2)
    else:
        raise RuntimeError("database not reachable")
    config.upload_dir().mkdir(parents=True, exist_ok=True)
    yield


app = FastAPI(title="Email analytics ingest", lifespan=lifespan, docs_url=None, redoc_url=None)


@app.get("/health")
def health() -> dict:
    with psycopg.connect(config.db_conninfo()) as conn:
        conn.execute("SELECT 1")
    return {"status": "ok"}


@app.post("/uploads")
async def upload(file: UploadFile, x_ingest_token: str = Header(""), x_uploaded_by: str | None = Header(None)):
    expected = config.ingest_token()
    if not expected or not secrets.compare_digest(x_ingest_token, expected):
        raise HTTPException(401, "invalid ingest token")
    name = file.filename or "upload"
    if Path(name).suffix.lower() not in config.SUPPORTED:
        raise HTTPException(415, "Please upload the sheet as .xlsx, .xls, .xlsm or .csv")
    tmp_dir = config.upload_dir() / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=tmp_dir, suffix=Path(name).suffix.lower(), delete=False) as out:
        tmp = Path(out.name)
        size, limit = 0, config.max_upload_bytes()
        while chunk := await file.read(1 << 20):
            size += len(chunk)
            if size > limit:
                out.close()
                tmp.unlink(missing_ok=True)
                raise HTTPException(413, f"File is larger than {limit // (1024 * 1024)} MB")
            out.write(chunk)
    if size == 0:
        tmp.unlink(missing_ok=True)
        raise HTTPException(400, "The file is empty")
    try:
        return await run_in_threadpool(process, tmp, name, x_uploaded_by)
    finally:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
