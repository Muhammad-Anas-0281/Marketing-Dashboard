import pytest

from app.sheet import read_sheet, standardise
from tests.conftest import SAMPLES


def test_report_tab_beats_decoy_tab(cfg):
    s = read_sheet(SAMPLES / "sheet_day1.xlsx", cfg)
    assert s.tab == "Daily Reports" and s.header_row == 1
    df = standardise(s.rows, cfg)
    assert "domain" in df.columns and "open %" not in [c.lower() for c in df.columns]


def test_csv_is_read(cfg):
    s = read_sheet(SAMPLES / "sheet_day1.csv", cfg)
    assert s.tab is None and s.rows.height == 7


def test_wrong_layout_is_explained(cfg):
    with pytest.raises(ValueError, match="No tab has the required columns"):
        read_sheet(SAMPLES / "wrong_layout.xlsx", cfg)


def test_header_below_title_rows(cfg, tmp_path):
    import xlsxwriter
    p = tmp_path / "titled.xlsx"
    wb = xlsxwriter.Workbook(p)
    ws = wb.add_worksheet("Report")
    ws.write(0, 0, "Daily email report")
    ws.write_row(2, 0, ["Date", "Campaign Name", "Sent", "Opens"])
    ws.write_row(3, 0, ["9/2/2026", "X", 100, 10])
    wb.close()
    s = read_sheet(p, cfg)
    assert s.header_row == 3 and s.rows.height == 1
