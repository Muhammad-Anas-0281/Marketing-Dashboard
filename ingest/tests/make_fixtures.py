"""Generate synthetic fixture files in the same layout as the daily Google Sheet export.

Run from the repo root:  python ingest/tests/make_fixtures.py
Names, domains and numbers are made up (no real client data in the repository).
"""
import datetime as dt
from pathlib import Path

import xlsxwriter

OUT = Path(__file__).parent / "fixtures"
OUT.mkdir(exist_ok=True)

HEADERS = ["Date", "Client", "Campaign Name", "Domain", "Segmentation Used", "Time", "Sender",
           "Subject line", "Sent", "Opens", "Open %", "Clicks", "Click %", "Unsubs", "Unsub %",
           "Bounce", "Abuses", "Bounce %", "Abuse %", "Hour", "", ""]

# date, client, campaign, domain, segment, time, sender, subject, sent, opens, clicks, unsubs, bounce, abuses
DAY1 = [
    ("9/2/2026", "AC", "AutoShield", "mail.alpha-example.com", "SegA", "11:04:00 PM",
     "Auto Shield <noreply@mail.alpha-example.com>", "Your Plan Details Are Updated", 45837, 14508, 11, 40, 155, 5),
    ("9/2/2026", "AC", "AutoShield", "mail.alpha-example.com", "SegB", "10:53:00 PM",
     "Auto Shield <noreply@mail.alpha-example.com>", "Your Plan Details Are Updated", 30903, 7631, 6, 18, 109, 8),
    ("9/2/2026", "BX", "LifeCover", "news.beta-example.com", "SegA", "8:11:00 PM",
     "Life Cover <noreply@news.beta-example.com>", "Get Your Free Quote", 4490, 111, 1, 0, 10, 0),
    ("9/2/2026", "BX", "LifeCover", "post.gamma-example.com", "SegA", "8:10:00 PM",
     "Life Cover <noreply@post.gamma-example.com>", "Get Your Free Quote", 4490, 4, 0, 0, 10, 0),
    ("9/2/2026", "CM", "LoanRefi", "mail.alpha-example.com", "SegC", "7:00:00 PM",
     "Loan Team <noreply@mail.alpha-example.com>", "Your Refinance Options", 34913, 17211, 38, 53, 87, 10),
    ("9/3/2026", "AC", "AutoShield", "mail.alpha-example.com", "SegA", "9:00:00 AM",
     "Auto Shield <noreply@mail.alpha-example.com>", "Plan Reminder", 20000, 5000, 20, 10, 60, 1),
    ("9/3/2026", "BX", "LifeCover", "news.beta-example.com", "SegB", "10:30:00 AM",
     "Life Cover <noreply@news.beta-example.com>", "Term Life Options", 8000, 300, 2, 1, 20, 0),
]


def pct(a, b):
    return round(100 * a / b, 2) if b else 0


def write_rows(ws, rows, start=1, excel_cells=False, fmt=None):
    for i, r in enumerate(rows, start=start):
        (d, client, camp, dom, seg, tm, sender, subj, sent, opens, clicks, unsubs, bounce, abuses) = r
        hour = dt.datetime.strptime(tm, "%I:%M:%S %p").hour if tm else ""
        if excel_cells and d:                       # real date/time cells, like a Google export
            ws.write_datetime(i, 0, dt.datetime.strptime(d, "%m/%d/%Y"), fmt["date"])
            ws.write_datetime(i, 5, dt.datetime.combine(dt.date(1899, 12, 31),
                              dt.datetime.strptime(tm, "%I:%M:%S %p").time()), fmt["time"])
        else:
            ws.write(i, 0, d)
            ws.write(i, 5, tm)
        vals = [client, camp, dom, seg]
        for j, v in enumerate(vals, start=1):
            ws.write(i, j, v)
        ws.write(i, 6, sender)
        ws.write(i, 7, subj)
        nums = [sent, opens, pct(opens, sent) if sent != "" else "", clicks,
                pct(clicks, sent) if sent != "" else "", unsubs, pct(unsubs, sent) if sent != "" else "",
                bounce, abuses, pct(bounce, sent) if sent != "" else "", pct(abuses, sent) if sent != "" else "",
                f"{hour}.00" if hour != "" else ""]
        for j, v in enumerate(nums, start=8):
            ws.write(i, j, v)


def workbook(name, rows, extra_rows=(), excel_cells=False):
    wb = xlsxwriter.Workbook(OUT / name)
    fmt = {"date": wb.add_format({"num_format": "m/d/yyyy"}), "time": wb.add_format({"num_format": "h:mm:ss AM/PM"})}
    summary = wb.add_worksheet("Summary")              # first tab is NOT the data tab
    summary.write(0, 0, "Monthly notes")
    ws = wb.add_worksheet("Daily Report")
    ws.write_row(0, 0, HEADERS)
    write_rows(ws, rows, excel_cells=excel_cells, fmt=fmt)
    write_rows(ws, extra_rows, start=len(rows) + 1)
    wb.close()


# Day 1 export: data rows + a blank row + a row not filled in yet + one bad row (bounce > sent)
blank = ("", "", "", "", "", "", "", "", "", "", "", "", "", "")
unfinished = ("9/3/2026", "CM", "LoanRefi", "mail.alpha-example.com", "SegC", "6:00:00 PM",
              "Loan Team <noreply@mail.alpha-example.com>", "New Rates", "", "", "", "", "", "")
bad = ("9/3/2026", "CM", "LoanRefi", "post.gamma-example.com", "SegA", "5:00:00 PM",
       "Loan Team <noreply@post.gamma-example.com>", "New Rates", 100, 5, 0, 0, 250, 0)
workbook("sheet_export_day1.xlsx", DAY1, extra_rows=[blank, unfinished, bad])

# Day 2 export of the SAME sheet: opens/clicks of 9/2 grew, 9/3 unchanged, the
# unfinished row is now filled in, the bad row is fixed, and 9/4 is new. Real Excel date/time cells.
day2 = [list(r) for r in DAY1]
for r in day2:
    if r[0] == "9/2/2026":
        r[9] += 100      # opens
        r[10] += 5       # clicks
day2 += [
    ("9/3/2026", "CM", "LoanRefi", "mail.alpha-example.com", "SegC", "6:00:00 PM",
     "Loan Team <noreply@mail.alpha-example.com>", "New Rates", 5000, 900, 9, 3, 12, 0),
    ("9/3/2026", "CM", "LoanRefi", "post.gamma-example.com", "SegA", "5:00:00 PM",
     "Loan Team <noreply@post.gamma-example.com>", "New Rates", 1000, 50, 1, 0, 25, 0),
    ("9/4/2026", "AC", "AutoShield", "news.beta-example.com", "SegB", "12:15:00 PM",
     "Auto Shield <noreply@news.beta-example.com>", "Last Chance", 15000, 4000, 30, 12, 40, 2),
]
workbook("sheet_export_day2.xlsx", [tuple(r) for r in day2], excel_cells=True)

# Future revenue file (feature switched off by default)
wb = xlsxwriter.Workbook(OUT / "revenue_sample.xlsx")
ws = wb.add_worksheet("Revenue")
ws.write_row(0, 0, ["Date", "Campaign Name", "Revenue", "Orders", "Cost"])
for i, r in enumerate([("9/2/2026", "AutoShield", "12,500.50", 25, 1000),
                       ("9/2/2026", "LoanRefi", 8000, 12, 700),
                       ("9/2/2026", "UnknownCampaign", 500, 1, 0)], start=1):
    ws.write_row(i, 0, r)
wb.close()

# Not a valid file: no data tab with the required columns
wb = xlsxwriter.Workbook(OUT / "wrong_layout.xlsx")
wb.add_worksheet("Sheet1").write_row(0, 0, ["Foo", "Bar"])
wb.close()
print("fixtures written to", OUT)
