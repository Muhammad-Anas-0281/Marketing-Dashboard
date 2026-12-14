from datetime import date, time

import polars as pl

from app.rules import check_rows


def frame(rows, cols=("send_date", "campaign_name", "sent", "opens", "clicks", "unsubs", "bounces", "abuses",
                      "send_time", "hour")):
    return pl.DataFrame([dict(zip(cols, r)) for r in rows], schema={c: pl.Utf8 for c in cols})


def test_month_day_year_dates_and_excel_cells(cfg):
    c = check_rows(frame([("9/2/2026", "A", "10", "1", "0", "0", "0", "0", "11:04:00 PM", "23"),
                          ("2026-09-03 00:00:00", "A", "10", "1", "0", "0", "0", "0", "1899-12-31 08:00:00", "8"),
                          ("12/31/2026", "A", "10", "1", "0", "0", "0", "0", "8:00 AM", "8")]), cfg)
    assert c.good["send_date"].to_list() == [date(2026, 9, 2), date(2026, 9, 3), date(2026, 12, 31)]
    assert c.good["send_time"].to_list() == [time(23, 4), time(8, 0), time(8, 0)]


def test_numbers_with_commas_and_empty_counts_become_zero(cfg):
    c = check_rows(frame([("9/2/2026", "A", "45,837", "14,508", None, "40", "155", "5", None, None)]), cfg)
    r = c.good.row(0, named=True)
    assert (r["sent"], r["opens"], r["clicks"], r["bounces"]) == (45837, 14508, 0, 155)


def test_blank_unfinished_and_bad_rows(cfg):
    c = check_rows(frame([("9/2/2026", "A", "100", "10", "1", "0", "1", "0", None, None),
                          (None, None, None, None, None, None, None, None, None, None),        # blank
                          ("9/3/2026", "B", None, None, None, None, None, None, None, None),   # unfinished
                          ("9/3/2026", "C", "100", "5", "0", "0", "250", "0", None, None),     # bounce > sent
                          ("13/45/2026", "D", "100", "5", "0", "0", "1", "0", None, None),     # bad date
                          ("9/3/2026", "E", "lots", "5", "0", "0", "1", "0", None, None)]), cfg, first_row=2)
    assert c.good.height == 1 and c.unfinished == 1 and c.total == 5
    errors = dict(zip(c.bad["row_num"].to_list(), c.bad["error"].to_list()))
    assert errors == {5: "Bounce is larger than Sent",
                      6: "Date is not a valid date (expected month/day/year)",
                      7: "Sent is not a number"}


def test_invalid_hour_is_dropped_not_rejected(cfg):
    c = check_rows(frame([("9/2/2026", "A", "10", "1", "0", "0", "0", "0", None, "99")]), cfg)
    assert c.good["hour"].to_list() == [None] and c.bad.is_empty()
