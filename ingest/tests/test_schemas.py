import datetime as dt

import polars as pl

from src.schemas import type_and_validate


def frame(**cols):
    n = max(len(v) for v in cols.values())
    return pl.DataFrame({k: [None if x is None else str(x) for x in v] + [None] * (n - len(v))
                         for k, v in cols.items()}, schema={k: pl.Utf8 for k in cols})


def row(**over):
    base = dict(send_date=["9/2/2026"], campaign_name=["C1"], sent=["1000"], opens=["300"],
                clicks=["10"], unsubs=["1"], bounces=["5"], abuses=["0"])
    base.update({k: [v] if not isinstance(v, list) else v for k, v in over.items()})
    return frame(**base)


def test_month_day_year_date(config):
    good, bad, _ = type_and_validate(row(send_date="9/2/2026"), "sends", config["settings"])
    assert good["send_date"][0] == dt.date(2026, 9, 2) and bad.height == 0


def test_excel_date_cell_text(config):
    good, _, _ = type_and_validate(row(send_date="2026-09-02 00:00:00"), "sends", config["settings"])
    assert good["send_date"][0] == dt.date(2026, 9, 2)


def test_invalid_date_rejected(config):
    good, bad, _ = type_and_validate(row(send_date="31/31/2026"), "sends", config["settings"])
    assert good.height == 0 and "not a valid date" in bad["error"][0]


def test_twelve_hour_and_excel_times(config):
    df = row(send_date=["9/2/2026"] * 4, campaign_name=["a", "b", "c", "d"], sent=["1"] * 4,
             opens=["0"] * 4, clicks=["0"] * 4, unsubs=["0"] * 4, bounces=["0"] * 4, abuses=["0"] * 4,
             send_time=["11:04:00 PM", "8:00 AM", "1899-12-31 23:04:00", "0.5"])
    good, _, _ = type_and_validate(df, "sends", config["settings"])
    assert good["send_time"].to_list() == [dt.time(23, 4), dt.time(8, 0), dt.time(23, 4), dt.time(12, 0)]


def test_commas_and_hour_column(config):
    good, _, _ = type_and_validate(row(sent="45,837", hour="23.00"), "sends", config["settings"])
    assert good["sent"][0] == 45837 and good["hour"][0] == 23


def test_bounce_above_sent_rejected(config):
    good, bad, _ = type_and_validate(row(sent="100", bounces="250"), "sends", config["settings"])
    assert good.height == 0 and "bounces > sent" in bad["error"][0]


def test_text_in_number_and_negative(config):
    good, bad, _ = type_and_validate(row(sent=["abc", "10"], opens=["1", "-2"], send_date=["9/2/2026"] * 2,
                                         campaign_name=["a", "b"]), "sends", config["settings"])
    assert good.height == 0
    assert "sent is not a number" in bad["error"][0] and "opens is negative" in bad["error"][1]


def test_blank_rows_dropped_and_unfinished_skipped(config):
    df = frame(send_date=["9/2/2026", None, "9/3/2026"], campaign_name=["a", None, "b"],
               sent=["10", None, None], opens=["1", None, None])
    good, bad, skipped = type_and_validate(df, "sends", config["settings"])
    assert good.height == 1 and bad.height == 0 and skipped == 1


def test_missing_campaign_rejected(config):
    good, bad, _ = type_and_validate(row(campaign_name=[None]), "sends", config["settings"])
    assert good.height == 0 and "missing campaign_name" in bad["error"][0]


def test_rejected_rows_keep_original_text(config):
    _, bad, _ = type_and_validate(row(sent="1,0x0"), "sends", config["settings"])
    assert bad["sent"][0] == "1,0x0" and bad["row_num"][0] == 1


def test_revenue_money(config):
    df = frame(campaign_name=["A"], revenue_date=["9/2/2026"], revenue=["₹1,234.567"], orders=["3"])
    good, _, _ = type_and_validate(df, "revenue", config["settings"])
    assert good["revenue"][0] == 1234.57 and good["orders"][0] == 3
