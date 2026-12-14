from pathlib import Path

from src.main import file_kind


def test_any_name_is_a_sends_file_unless_revenue():
    assert file_kind(Path("Campaign Report - Daily Report.xlsx")) == "sends"
    assert file_kind(Path("Revenue_2026-09-02.xlsx")) == "revenue"
