"""Column types and validation rules for each file kind (pure Polars, no database)."""
import polars as pl

DATE_COL = {"sends": "send_date", "revenue": "revenue_date"}
REQUIRED = {                       # columns the file must have, and rows must fill in
    "sends": ["send_date", "campaign_name", "sent"],
    "revenue": ["campaign_name", "revenue_date", "revenue"],
}
INT_COLS = {
    "sends": ["sent", "opens", "clicks", "unsubs", "bounces", "abuses", "hour"],
    "revenue": ["orders"],
}
MONEY_COLS = {"sends": [], "revenue": ["revenue", "cost"]}
COUNT_COLS = {                     # the numbers of a row; all empty = "not filled in yet"
    "sends": ["sent", "opens", "clicks", "unsubs", "bounces", "abuses"],
    "revenue": ["revenue", "orders", "cost"],
}
NOT_ABOVE_SENT = ["bounces", "unsubs", "abuses"]   # these can never exceed Sent
TEXT_COLS = {
    "sends": ["client", "campaign_name", "domain", "segment", "sender", "subject_line"],
    "revenue": ["campaign_name", "currency"],
}
DEFAULT_DATE_FORMATS = ["%Y-%m-%d", "%m/%d/%Y"]
DEFAULT_TIME_FORMATS = ["%I:%M:%S %p", "%I:%M %p", "%H:%M:%S", "%H:%M"]


def parse_date(col: str, formats: list[str]) -> pl.Expr:
    """Text -> date. Drops a time part ('2026-09-02 00:00:00' from Excel date cells)."""
    s = pl.col(col).str.strip_chars().str.replace(r"[ T].*$", "")
    return pl.coalesce([s.str.to_date(f, strict=False) for f in formats])


def parse_time(col: str, formats: list[str]) -> pl.Expr:
    """Text -> time of day. Accepts '11:04:00 PM', '23:04', Excel time cells
    ('1899-12-31 23:04:00') and Excel day fractions ('0.9611')."""
    s = pl.col(col).str.strip_chars().str.to_uppercase().str.replace(r"^\d{4}-\d{2}-\d{2}[ T]", "")
    frac = s.cast(pl.Float64, strict=False)
    secs = (frac * 86400).round(0).cast(pl.Int64)
    from_frac = (pl.when((frac >= 0) & (frac < 1))
                 .then(pl.format("{}:{}:{}", secs // 3600, (secs % 3600) // 60, secs % 60))
                 .str.to_time("%H:%M:%S", strict=False))
    return pl.coalesce([s.str.to_time(f, strict=False) for f in formats] + [from_frac])


def parse_number(col: str) -> pl.Expr:
    return pl.col(col).str.replace_all(r"[,\s₹$%]", "").cast(pl.Float64, strict=False)


def type_and_validate(df: pl.DataFrame, kind: str, settings: dict | None = None
                      ) -> tuple[pl.DataFrame, pl.DataFrame, int]:
    """Split standardised text rows into (good typed rows, rejected rows with reasons,
    number of skipped rows). Fully blank rows are dropped silently; rows that have a
    name but no numbers yet are skipped (they load once the sheet is filled in)."""
    settings = settings or {}
    date_formats = settings.get("date_formats") or DEFAULT_DATE_FORMATS
    time_formats = settings.get("time_formats") or DEFAULT_TIME_FORMATS
    date_col = DATE_COL[kind]

    df = df.with_row_index("row_num", offset=1).with_columns(pl.col("row_num").cast(pl.Int32))
    for c in REQUIRED[kind] + COUNT_COLS[kind]:
        if c not in df.columns:
            df = df.with_columns(pl.lit(None, dtype=pl.Utf8).alias(c))

    no_numbers = pl.all_horizontal([pl.col(c).is_null() for c in COUNT_COLS[kind]])
    df = df.filter(~(no_numbers & pl.col("campaign_name").is_null()))      # blank rows
    skipped = df.filter(no_numbers).height
    text = df.filter(~no_numbers)                                           # rows to validate

    nums = [c for c in INT_COLS[kind] + MONEY_COLS[kind] if c in text.columns]
    keep_raw = sorted(set(REQUIRED[kind] + nums + [date_col]))
    text = text.with_columns([pl.col(c).alias(f"_raw_{c}") for c in keep_raw])
    exprs = [parse_date(date_col, date_formats).alias(date_col)]
    for c in nums:
        v = parse_number(c)
        exprs.append((v.round(0).cast(pl.Int64) if c in INT_COLS[kind] else v.round(2)).alias(c))
    if "send_time" in text.columns:
        exprs.append(parse_time("send_time", time_formats).alias("send_time"))
    typed = text.with_columns(exprs)
    if "hour" in typed.columns:      # keep the sheet's Hour only when it is a real hour
        typed = typed.with_columns(pl.when(pl.col("hour").is_between(0, 23)).then(pl.col("hour")).alias("hour"))

    t = pl.col
    def raw(c: str) -> pl.Expr:
        return pl.col(f"_raw_{c}")
    checks = [pl.when(raw(c).is_null()).then(pl.lit(f"missing {c}")) for c in REQUIRED[kind]]
    checks.append(pl.when(raw(date_col).is_not_null() & t(date_col).is_null())
                  .then(pl.lit(f"{date_col} is not a valid date (expected month/day/year)")))
    for c in nums:
        if c == "hour":
            continue
        checks.append(pl.when(raw(c).is_not_null() & t(c).is_null()).then(pl.lit(f"{c} is not a number")))
        checks.append(pl.when(t(c) < 0).then(pl.lit(f"{c} is negative")))
    if kind == "sends":
        for c in NOT_ABOVE_SENT:
            if c in typed.columns:
                checks.append(pl.when(t(c) > t("sent")).then(pl.lit(f"{c} > sent")))

    typed = typed.with_columns(pl.concat_str(checks, separator="; ", ignore_nulls=True).alias("_error"))
    is_bad = t("_error").fill_null("") != ""
    helpers = [c for c in typed.columns if c.startswith("_raw_")]
    errors = typed.filter(is_bad).select("row_num", "_error")
    bad = (errors.join(text.drop(helpers), on="row_num", how="left")
           .rename({"_error": "error"}))
    good = (typed.filter(~is_bad).drop(["_error", *helpers])
            .with_columns([t(c).fill_null(0) for c in COUNT_COLS[kind] if c in INT_COLS[kind]]))
    return good, bad, skipped
