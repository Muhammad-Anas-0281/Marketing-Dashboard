"""Turn text rows into typed rows and split them into good, rejected and unfinished."""
from dataclasses import dataclass

import polars as pl

from .sheet import REQUIRED

COUNTS = ["sent", "opens", "clicks", "unsubs", "bounces", "abuses"]   # all empty = not filled in yet
NOT_ABOVE_SENT = ["bounces", "unsubs", "abuses"]
DEFAULT_DATE_FORMATS = ["%Y-%m-%d", "%m/%d/%Y"]
DEFAULT_TIME_FORMATS = ["%I:%M:%S %p", "%I:%M %p", "%H:%M:%S", "%H:%M"]
LABELS = {"send_date": "Date", "campaign_name": "Campaign Name", "sent": "Sent", "opens": "Opens",
          "clicks": "Clicks", "unsubs": "Unsubs", "bounces": "Bounce", "abuses": "Abuses"}


@dataclass
class Checked:
    good: pl.DataFrame      # typed rows ready to store
    bad: pl.DataFrame       # row_num, error + the row's original text
    unfinished: int         # rows with a campaign but no numbers yet
    total: int              # non-blank rows in the sheet


def parse_date(col: str, formats: list[str]) -> pl.Expr:
    """Text -> date. Drops a time part ('2026-09-02 00:00:00' from Excel date cells)."""
    s = pl.col(col).str.strip_chars().str.replace(r"[ T].*$", "")
    return pl.coalesce([s.str.to_date(f, strict=False) for f in formats])


def parse_time(col: str, formats: list[str]) -> pl.Expr:
    """Text -> time. Accepts '11:04:00 PM', '23:04', Excel time cells ('1899-12-31 23:04:00')
    and Excel day fractions ('0.9611')."""
    s = pl.col(col).str.strip_chars().str.to_uppercase().str.replace(r"^\d{4}-\d{2}-\d{2}[ T]", "")
    frac = s.cast(pl.Float64, strict=False)
    secs = (frac * 86400).round(0).cast(pl.Int64)
    from_frac = (pl.when((frac >= 0) & (frac < 1))
                 .then(pl.format("{}:{}:{}", secs // 3600, (secs % 3600) // 60, secs % 60))
                 .str.to_time("%H:%M:%S", strict=False))
    return pl.coalesce([s.str.to_time(f, strict=False) for f in formats] + [from_frac])


def parse_number(col: str) -> pl.Expr:
    return pl.col(col).str.replace_all(r"[,\s₹$%]", "").cast(pl.Float64, strict=False)


def check_rows(df: pl.DataFrame, cfg: dict, first_row: int = 2) -> Checked:
    """first_row = sheet row number of the first data row (header row + 1), so rejected
    rows can be found in the sheet by their row number."""
    date_formats = cfg.get("date_formats") or DEFAULT_DATE_FORMATS
    time_formats = cfg.get("time_formats") or DEFAULT_TIME_FORMATS

    df = df.with_row_index("row_num", offset=first_row).with_columns(pl.col("row_num").cast(pl.Int32))
    for c in REQUIRED + COUNTS:
        if c not in df.columns:
            df = df.with_columns(pl.lit(None, dtype=pl.Utf8).alias(c))

    no_numbers = pl.all_horizontal([pl.col(c).is_null() for c in COUNTS])
    df = df.filter(~(no_numbers & pl.col("campaign_name").is_null()))          # blank rows
    total = df.height
    unfinished = df.filter(no_numbers).height
    text = df.filter(~no_numbers)

    ints = [c for c in COUNTS + ["hour"] if c in text.columns]
    keep_raw = sorted(set(REQUIRED + ints))
    text_kept = text.with_columns([pl.col(c).alias(f"_raw_{c}") for c in keep_raw])
    exprs = [parse_date("send_date", date_formats).alias("send_date")]
    exprs += [parse_number(c).round(0).cast(pl.Int64).alias(c) for c in ints]
    if "send_time" in text.columns:
        exprs.append(parse_time("send_time", time_formats).alias("send_time"))
    typed = text_kept.with_columns(exprs)
    if "hour" in typed.columns:      # keep the sheet's Hour only when it is a real hour
        typed = typed.with_columns(pl.when(pl.col("hour").is_between(0, 23)).then(pl.col("hour")).alias("hour"))

    def raw(c: str) -> pl.Expr:
        return pl.col(f"_raw_{c}")

    t = pl.col
    checks = [pl.when(raw(c).is_null()).then(pl.lit(f"{LABELS[c]} is empty")) for c in REQUIRED]
    checks.append(pl.when(raw("send_date").is_not_null() & t("send_date").is_null())
                  .then(pl.lit("Date is not a valid date (expected month/day/year)")))
    for c in COUNTS:
        checks.append(pl.when(raw(c).is_not_null() & t(c).is_null()).then(pl.lit(f"{LABELS[c]} is not a number")))
        checks.append(pl.when(t(c) < 0).then(pl.lit(f"{LABELS[c]} is negative")))
    for c in NOT_ABOVE_SENT:
        checks.append(pl.when(t(c) > t("sent")).then(pl.lit(f"{LABELS[c]} is larger than Sent")))

    typed = typed.with_columns(pl.concat_str(checks, separator="; ", ignore_nulls=True).alias("_error"))
    is_bad = t("_error").fill_null("") != ""
    helpers = [c for c in typed.columns if c.startswith("_raw_")]
    bad = (typed.filter(is_bad).select("row_num", "_error")
           .join(text, on="row_num", how="left").rename({"_error": "error"}))
    good = (typed.filter(~is_bad).drop(["_error", *helpers])
            .with_columns([t(c).fill_null(0) for c in COUNTS]))
    return Checked(good, bad, unfinished, total)
