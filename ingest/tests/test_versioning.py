import polars as pl

from src.loader import date_fingerprints
from src.readers import read_file, standardise
from src.schemas import type_and_validate
from tests.conftest import FIXTURES


def good_rows(name, config):
    df = standardise(read_file(FIXTURES / name, "sends", config), "sends", config)
    return type_and_validate(df, "sends", config["settings"])


def test_day1_counts(config):
    good, bad, skipped = good_rows("sheet_export_day1.xlsx", config)
    assert (good.height, bad.height, skipped) == (7, 1, 1)


def test_row_order_does_not_change_fingerprint(config):
    good, _, _ = good_rows("sheet_export_day1.xlsx", config)
    shuffled = good.sample(fraction=1.0, shuffle=True, seed=1).with_columns(pl.col("row_num").reverse())
    assert date_fingerprints(good, "sends") == date_fingerprints(shuffled, "sends")


def test_changed_numbers_change_only_their_date(config):
    d1, _, _ = good_rows("sheet_export_day1.xlsx", config)
    d2, bad2, _ = good_rows("sheet_export_day2.xlsx", config)
    f1, f2 = date_fingerprints(d1, "sends"), date_fingerprints(d2, "sends")
    changed = {d for d in f2 if f1.get(d, (None,))[0] != f2[d][0]}
    assert bad2.height == 0
    # 9/2 opens grew, 9/3 got two more rows, 9/4 is new
    assert sorted(str(d) for d in changed) == ["2026-09-02", "2026-09-03", "2026-09-04"]
