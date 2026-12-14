import polars as pl
import pytest
import xlsxwriter

from src.readers import read_file, standardise
from tests.conftest import FIXTURES


def test_picks_data_tab_and_drops_percent_columns(config):
    df = standardise(read_file(FIXTURES / "sheet_export_day1.xlsx", "sends", config), "sends", config)
    assert df.columns == ["send_date", "client", "campaign_name", "domain", "segment", "send_time", "sender",
                          "subject_line", "sent", "opens", "clicks", "unsubs", "bounces", "abuses", "hour"]
    assert df["send_date"][0] == "9/2/2026"


def test_header_row_found_below_title_rows(tmp_path, config):
    p = tmp_path / "titled.xlsx"
    wb = xlsxwriter.Workbook(p)
    ws = wb.add_worksheet("Report")
    ws.write(0, 0, "Daily campaign report")
    ws.write_row(2, 0, ["DATE ", " Campaign  Name", "Sent"])
    ws.write_row(3, 0, ["9/2/2026", "X", 5])
    wb.close()
    df = standardise(read_file(p, "sends", config), "sends", config)
    assert df.to_dicts() == [{"send_date": "9/2/2026", "campaign_name": "X", "sent": "5"}]


def test_csv_export(tmp_path, config):
    p = tmp_path / "export.csv"
    pl.DataFrame({"Date": ["9/2/2026"], "Campaign Name": ["X"], "Sent": ["1,000"], "Open %": ["5"]}).write_csv(p)
    df = standardise(read_file(p, "sends", config), "sends", config)
    assert df.columns == ["send_date", "campaign_name", "sent"] and df["sent"][0] == "1,000"


def test_wrong_layout_is_reported(config):
    with pytest.raises(ValueError, match="no tab with the required columns"):
        read_file(FIXTURES / "wrong_layout.xlsx", "sends", config)


def test_best_matching_tab_wins_over_first(tmp_path, config):
    """A raw export tab first (has Sent Date, Campaign Name, Sent) must lose to the report tab."""
    import xlsxwriter

    from src.readers import read_file

    p = tmp_path / "workbook.xlsx"
    wb = xlsxwriter.Workbook(p)
    dump = wb.add_worksheet("Dump")
    dump.write_row(0, 0, ["Campaign Id", "Campaign Name", "Sender", "Sent Date", "Sent", "Unique Opened", "Bounce"])
    dump.write_row(1, 0, ["1", "C8_EM_X_02092026", "A <a@x.com>", "2026-09-02 23:04:00", "100", "10", "1"])
    rep = wb.add_worksheet("Daily Reports")
    rep.write_row(0, 0, ["Date", "Client", "Campaign Name", "Domain", "Sender", "Subject line", "Sent", "Opens",
                         "Clicks", "Unsubs", "Bounce", "Abuses"])
    rep.write_row(1, 0, ["9/2/2026", "EM", "X", "x.com", "A <a@x.com>", "Hi", "100", "10", "1", "0", "1", "0"])
    rep.write_row(2, 0, ["9/2/2026", "EM", "Y", "x.com", "A <a@x.com>", "Hi", "100", "10", "1", "0", "1", "0"])
    copy = wb.add_worksheet("Sheet13")  # same headers, fewer rows: loses the tie
    copy.write_row(0, 0, ["Date", "Client", "Campaign Name", "Domain", "Sender", "Subject line", "Sent", "Opens",
                          "Clicks", "Unsubs", "Bounce", "Abuses"])
    copy.write_row(1, 0, ["9/2/2026", "EM", "X", "x.com", "A <a@x.com>", "Hi", "100", "10", "1", "0", "1", "0"])
    wb.close()
    df = read_file(p, "sends", config)
    assert "Domain" in df.columns and df.height == 2
