from datetime import date

import polars as pl

from app.store import date_fingerprints


def rows(opens):
    return pl.DataFrame({"send_date": [date(2026, 9, 2), date(2026, 9, 2), date(2026, 9, 3)],
                         "campaign_name": ["A", "B", "A"], "sent": [10, 20, 30], "opens": opens})


def test_row_order_does_not_matter_but_numbers_do():
    a = date_fingerprints(rows([1, 2, 3]))
    b = date_fingerprints(rows([1, 2, 3]).reverse())
    c = date_fingerprints(rows([1, 9, 3]))
    assert a == b
    assert a[date(2026, 9, 2)] != c[date(2026, 9, 2)] and a[date(2026, 9, 3)] == c[date(2026, 9, 3)]
