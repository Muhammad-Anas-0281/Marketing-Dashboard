"""End-to-end load against a real, EMPTY PostgreSQL (CI). Opt-in: RUN_DB_TESTS=1.

Never point this at a database with real data: it truncates the raw tables.
"""
import os
import shutil

import psycopg
import pytest

from src import main as M
from src import settings as S
from tests.conftest import FIXTURES

pytestmark = pytest.mark.skipif(os.getenv("RUN_DB_TESTS") != "1", reason="set RUN_DB_TESTS=1 to run")

LATEST = """
SELECT count(*), sum(sent), sum(opens), sum(clicks)
FROM raw.email_sends s
JOIN (SELECT data_date, max(load_id) AS load_id FROM raw.date_versions
      WHERE kind = 'sends' GROUP BY 1) v ON s.send_date = v.data_date AND s.load_id = v.load_id
"""


@pytest.fixture()
def env(tmp_path, monkeypatch):
    for name, sub in (("INBOX", "inbox"), ("PROCESSED", "processed"), ("REJECTED", "rejected")):
        monkeypatch.setattr(S, name, tmp_path / sub)
    S.INBOX.mkdir()
    conn = psycopg.connect(S.db_dsn())
    M.ensure_tables(conn)
    conn.execute("TRUNCATE raw.email_sends, raw.date_versions, ops.ingestion_log RESTART IDENTITY")
    conn.commit()
    yield conn
    conn.close()


def drop(name, as_name=None):
    shutil.copy(FIXTURES / name, S.INBOX / (as_name or name))
    return M.main()


def test_reupload_replaces_numbers_instead_of_adding(env):
    assert drop("sheet_export_day1.xlsx", "Campaign Report.xlsx") == 0
    n, sent, opens, clicks = env.execute(LATEST).fetchone()
    assert (n, sent, opens, clicks) == (7, 148633, 44765, 78)

    # same sheet next day, same file name, higher opens/clicks + new rows
    assert drop("sheet_export_day2.xlsx", "Campaign Report.xlsx") == 0
    n, sent, opens, clicks = env.execute(LATEST).fetchone()
    assert (n, sent, opens, clicks) == (10, 169633, 50215, 143)

    # identical upload again: skipped, nothing changes
    assert drop("sheet_export_day2.xlsx", "Campaign Report (1).xlsx") == 0
    assert env.execute(LATEST).fetchone()[:2] == (10, 169633)
    statuses = [r[0] for r in env.execute("SELECT status FROM ops.ingestion_log ORDER BY id")]
    assert statuses == ["partial", "success", "skipped"]
    # both archived copies kept despite the identical file name
    assert len(list(S.PROCESSED.rglob("*Campaign Report*.xlsx"))) == 3


def test_wrong_layout_fails_cleanly(env):
    assert drop("wrong_layout.xlsx") == 1
    row = env.execute("SELECT status, error FROM ops.ingestion_log").fetchone()
    assert row[0] == "failed" and "required columns" in row[1]
    assert (S.REJECTED / "wrong_layout.xlsx").exists() or list(S.REJECTED.glob("*wrong_layout.xlsx"))
