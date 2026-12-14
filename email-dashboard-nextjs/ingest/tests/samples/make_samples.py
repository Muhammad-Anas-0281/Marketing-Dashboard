"""Generate synthetic sample sheets (no real data). Run: python tests/samples/make_samples.py

  sheet_day1.xlsx   first upload: decoy 'Dump' tab first, real 'Daily Reports' tab, text dates,
                    1 blank row, 1 unfinished row, 1 bad row (Bounce larger than Sent)
  sheet_day2.xlsx   next day's export of the same sheet: Excel date/time cells, higher opens/clicks
                    on 9/2, the unfinished row filled in, the bad row fixed, a new date 9/4
  sheet_day1.csv    the good rows of day 1 as CSV
  wrong_layout.xlsx no tab with the required columns
  demo_60_days.xlsx realistic 60 days for trying the dashboard
"""
import random
from datetime import date, datetime, time, timedelta
from pathlib import Path

import xlsxwriter

OUT = Path(__file__).resolve().parent
HEADERS = ["Date", "Client", "Campaign Name", "Domain", "Segmentation Used", "Time", "Sender", "Subject line",
           "Sent", "Opens", "Open %", "Clicks", "Click %", "Unsubs", "Unsub %", "Bounce", "Abuses", "Bounce %",
           "Abuse %", "Hour", "", ""]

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
UNFINISHED = ("9/3/2026", "CM", "LoanRefi", "post.gamma-example.com", "SegC", "11:15:00 AM",
              "Loan Team <noreply@post.gamma-example.com>", "Rates Dropped", None, None, None, None, None, None)
BAD = ("9/3/2026", "BX", "LifeCover", "post.gamma-example.com", "SegC", "1:00:00 PM",
       "Life Cover <noreply@post.gamma-example.com>", "Quote Inside", 100, 5, 0, 0, 250, 0)


def pct(a, b):
    return round(100 * a / b, 2) if a is not None and b else None


def full_row(r):
    d, cl, ca, do, se, ti, sn, su, sent, op, ck, un, bo, ab = r
    hour = datetime.strptime(ti, "%I:%M:%S %p").hour if isinstance(ti, str) else ti.hour
    return [d, cl, ca, do, se, ti, sn, su, sent, op, pct(op, sent), ck, pct(ck, sent), un, pct(un, sent),
            bo, ab, pct(bo, sent), pct(ab, sent), hour, None, None]


def workbook(name, rows, excel_cells=False, decoy=True):
    wb = xlsxwriter.Workbook(OUT / name)
    dfmt, tfmt = wb.add_format({"num_format": "m/d/yyyy"}), wb.add_format({"num_format": "h:mm:ss AM/PM"})
    if decoy:  # an ESP raw export tab that also has Campaign Name, Sent Date and Sent
        dump = wb.add_worksheet("Dump")
        dump.write_row(0, 0, ["Campaign Id", "Campaign Name", "Sender", "Sent Date", "Sent", "Unique Opened", "Bounce"])
        dump.write_row(1, 0, ["1", "C1_AC_AutoShield_02092026", "x", "2026-09-02 23:04:00", 45992, 14508, 155])
    wb.add_worksheet("Summary").write(0, 0, "Daily totals are on the Daily Reports tab")
    ws = wb.add_worksheet("Daily Reports")
    ws.write_row(0, 0, HEADERS)
    for i, r in enumerate(rows, start=1):
        if r is None:                                   # blank row in the middle
            continue
        vals = full_row(r)
        if excel_cells:
            m, d, y = (int(x) for x in vals[0].split("/"))
            ws.write_datetime(i, 0, datetime(y, m, d), dfmt)
            ws.write_datetime(i, 5, datetime.combine(date(1899, 12, 31), datetime.strptime(vals[5], "%I:%M:%S %p")
                                                     .time()), tfmt)
            ws.write_row(i, 1, vals[1:5])
            ws.write_row(i, 6, vals[6:])
        else:
            ws.write_row(i, 0, vals)
    wb.close()


def day2_rows():
    rows = []
    for r in DAY1:
        r = list(r)
        if r[0] == "9/2/2026" and r[2] in ("AutoShield", "LoanRefi"):
            r[9] += 100
            r[10] += 5
        rows.append(tuple(r))
    rows.append(UNFINISHED[:8] + (6000, 900, 9, 2, 15, 0))
    rows.append(BAD[:8] + (1000, 50, 1, 0, 25, 0))
    rows.append(("9/4/2026", "AC", "AutoShield", "mail.alpha-example.com", "SegA", "8:00:00 AM",
                 "Auto Shield <noreply@mail.alpha-example.com>", "New Plan Options", 15000, 4200, 30, 8, 40, 1))
    return rows


def demo(days=60, seed=7):
    """Plausible synthetic data: 5 clients, 12 campaigns, 9 domains, evening-heavy timing."""
    rnd = random.Random(seed)
    clients = {"AC": ["AutoShield", "HomeGuard"], "BX": ["LifeCover", "TermPlus", "HealthFirst"],
               "CM": ["LoanRefi", "QuickCash"], "DV": ["SolarSave", "EnergyPlus"],
               "EQ": ["DebtFree", "CreditFix", "TaxHelp"]}
    domains = [f"{p}.{n}-example.com" for p, n in [("mail", "alpha"), ("news", "beta"), ("post", "gamma"),
               ("go", "delta"), ("hello", "epsilon"), ("info", "zeta"), ("send", "eta"), ("mx", "theta"),
               ("biz", "iota")]]
    quality = {d: rnd.uniform(0.4, 1.6) for d in domains}
    segments = ["PD", "SegA", "SegB", "LE-3UOp", "ProData", "Elite"]
    subjects = ["Your Plan Details Are Updated", "Get Your Free Quote", "Rates Dropped Today", "Final Reminder",
                "Your Options Are Ready", "Approved: Next Steps", "Don't Miss This Offer"]
    start = date(2026, 9, 1)
    rows = []
    for k in range(days):
        day = start + timedelta(days=k)
        for _ in range(rnd.randint(18, 34)):
            cl = rnd.choice(list(clients))
            ca = rnd.choice(clients[cl])
            do = rnd.choice(domains)
            hr = rnd.choices(range(24), weights=[1] * 7 + [3, 4, 4, 3, 3, 3, 3, 3, 4, 5, 7, 9, 9, 8, 6, 3, 2])[0]
            sent = rnd.choice([4489, 4490, 5000, 15000, 20000, 30903, 34913, 45837]) + rnd.randint(-300, 300)
            q = quality[do] * (1.15 if 18 <= hr <= 21 else 1.0)
            opens = int(sent * min(0.6, rnd.uniform(0.02, 0.45) * q))
            clicks = int(opens * rnd.uniform(0.0005, 0.006) * q)
            rows.append((f"{day.month}/{day.day}/{day.year}", cl, ca, do, rnd.choice(segments),
                         time(hr, rnd.randint(0, 59)).strftime("%I:%M:%S %p").lstrip("0"),
                         f"{ca} <noreply@{do}>", rnd.choice(subjects), sent, opens, clicks,
                         int(sent * rnd.uniform(0, 0.002)), int(sent * rnd.uniform(0.001, 0.006) / q),
                         int(sent * rnd.uniform(0, 0.0004))))
    return rows


if __name__ == "__main__":
    workbook("sheet_day1.xlsx", DAY1[:5] + [None] + DAY1[5:] + [UNFINISHED, BAD])
    workbook("sheet_day2.xlsx", day2_rows(), excel_cells=True)
    with (OUT / "sheet_day1.csv").open("w") as f:
        f.write(",".join(h for h in HEADERS if h) + "\n")
        for r in DAY1:
            f.write(",".join("" if v is None else f'"{v}"' for v in full_row(r)[:20]) + "\n")
    wb = xlsxwriter.Workbook(OUT / "wrong_layout.xlsx")
    wb.add_worksheet("Sheet1").write_row(0, 0, ["Foo", "Bar"])
    wb.close()
    workbook("demo_60_days.xlsx", demo(), decoy=False)
    print("samples written to", OUT)
