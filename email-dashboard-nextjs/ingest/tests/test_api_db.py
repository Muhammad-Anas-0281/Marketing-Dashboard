"""End to end through the HTTP API against a real database. Opt-in: RUN_DB_TESTS=1.
Runs in the separate test database (TEST_DB_NAME, default email_analytics_test, created by
db/init/02-test-db.sh) and empties it before every test; it refuses any name not ending in _test."""
import os

import psycopg
import pytest

from tests.conftest import SAMPLES

pytestmark = pytest.mark.skipif(os.getenv("RUN_DB_TESTS") != "1", reason="set RUN_DB_TESTS=1")
TOTALS = "SELECT count(*), sum(sent), sum(opens), sum(clicks) FROM marts.email_sends"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    from app import config
    from app.main import app
    test_db = os.getenv("TEST_DB_NAME", "email_analytics_test")
    assert test_db.endswith("_test"), "the DB tests empty their database: use a *_test database"
    monkeypatch.setenv("DB_NAME", test_db)
    monkeypatch.setenv("UPLOAD_DIR", str(tmp_path))
    monkeypatch.setenv("INGEST_TOKEN", "t")
    with TestClient(app) as c:
        with psycopg.connect(config.db_conninfo()) as conn:
            conn.execute("TRUNCATE raw.email_sends, raw.date_versions, ops.rejected_rows, ops.uploads "
                         "RESTART IDENTITY CASCADE")
        yield c


def send(client, name, as_name=None, token="t"):
    with (SAMPLES / name).open("rb") as f:
        return client.post("/uploads", files={"file": (as_name or name, f)},
                           headers={"x-ingest-token": token, "x-uploaded-by": "admin"})


def db():
    from app import config
    return psycopg.connect(config.db_conninfo())


def test_daily_reuploads_replace_numbers(client, tmp_path):
    r = send(client, "sheet_day1.xlsx", "Campaign Report.xlsx").json()
    assert (r["status"], r["tab"], r["rows_valid"], r["rows_rejected"], r["rows_unfinished"]) == \
        ("partial", "Daily Reports", 7, 1, 1)
    assert r["top_errors"] == [{"error": "Bounce is larger than Sent", "rows": 1}]
    with db() as c:
        assert c.execute(TOTALS).fetchone() == (7, 148633, 44765, 78)
        assert c.execute("SELECT row_num, error FROM ops.rejected_rows").fetchall() == \
            [(11, "Bounce is larger than Sent")]

    r = send(client, "sheet_day2.xlsx", "Campaign Report.xlsx").json()
    assert (r["status"], r["dates_in_file"], r["dates_changed"]) == ("success", 3, 3)
    with db() as c:
        assert c.execute(TOTALS).fetchone() == (10, 170633, 50215, 133)

    r = send(client, "sheet_day2.xlsx", "Campaign Report (1).xlsx").json()
    assert r["status"] == "skipped" and "Identical to upload #2" in r["message"]
    with db() as c:
        assert c.execute(TOTALS).fetchone()[:2] == (10, 170633)
        statuses = [s for (s,) in c.execute("SELECT status FROM ops.uploads ORDER BY id")]
        assert statuses == ["partial", "success", "skipped"]
        assert all(p for (p,) in c.execute("SELECT stored_path FROM ops.uploads"))
    assert len(list(tmp_path.rglob("*Campaign Report*.xlsx"))) == 3


def test_unchanged_dates_are_not_stored_again(client):
    send(client, "sheet_day1.csv")
    r = send(client, "sheet_day1.xlsx").json()   # same 7 good rows + 1 bad: nothing new to store
    assert (r["dates_changed"], r["rows_stored"]) == (0, 0)


def test_wrong_layout_and_bad_requests(client):
    r = send(client, "wrong_layout.xlsx").json()
    assert r["status"] == "failed" and "No tab has the required columns" in r["message"]
    assert send(client, "sheet_day1.xlsx", token="wrong").status_code == 401
    assert client.post("/uploads", files={"file": ("notes.txt", b"hi")},
                       headers={"x-ingest-token": "t"}).status_code == 415
