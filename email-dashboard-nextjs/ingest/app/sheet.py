"""Read an uploaded sheet (Excel or CSV) as text and map its headers to standard names."""
import re
import warnings
from dataclasses import dataclass
from pathlib import Path

import polars as pl

# calamine/arrow interop notice from Polars; harmless and only noise in the logs
warnings.filterwarnings("ignore", message=r"from_arrow\(", category=FutureWarning)

REQUIRED = ["send_date", "campaign_name", "sent"]


@dataclass
class SheetData:
    rows: pl.DataFrame      # every column as text, original headers
    tab: str | None         # Excel tab that was read (None for CSV)
    header_row: int         # 1-based sheet row that holds the headers


def norm(header: object) -> str:
    """Header comparison key: lower case, single spaces, trimmed."""
    return re.sub(r"\s+", " ", str(header or "")).strip().lower()


def lookup_table(columns: dict) -> dict[str, str]:
    return {norm(alias): std for std, aliases in columns.items() for alias in aliases}


def _found(headers, lookup: dict) -> set[str]:
    return {lookup[norm(h)] for h in headers if h is not None and norm(h) in lookup}


def _has_required(headers, lookup: dict) -> bool:
    return set(REQUIRED) <= _found(headers, lookup)


def _read_tab(path: Path, tab: str, header_row: int | None = 0) -> pl.DataFrame:
    return pl.read_excel(path, engine="calamine", sheet_name=tab, drop_empty_rows=False,
                         read_options={"dtypes": "string", "header_row": header_row})


def _promote_header(raw: pl.DataFrame, i: int) -> pl.DataFrame:
    """Use row i of a header-less frame as the column names; data starts below it."""
    names, seen = [], set()
    for j, v in enumerate(raw.row(i)):
        name = str(v).strip() if v is not None and str(v).strip() else f"__blank_{j}"
        while name in seen:
            name += "_"
        seen.add(name)
        names.append(name)
    return raw.slice(i + 1).rename(dict(zip(raw.columns, names)))


def read_sheet(path: Path, cfg: dict) -> SheetData:
    """Return the data rows of the file.

    A workbook can hold many tabs that look alike (a raw export, report tabs, scratch
    copies). The tab whose headers match the most known columns wins; ties go to the tab
    with more rows, then to the earlier tab. Headers may sit below the first row (searched
    in the first 20 rows).
    """
    lookup = lookup_table(cfg["columns"])
    if path.suffix.lower() == ".csv":
        df = pl.read_csv(path, infer_schema_length=0, encoding="utf8-lossy", truncate_ragged_lines=True)
        if not _has_required(df.columns, lookup):
            raise ValueError(_missing_message(df.columns, lookup))
        return SheetData(df, None, 1)

    wanted = cfg.get("sheet_name") or None
    # keep empty rows so row numbers match the sheet (rejected rows are reported by sheet row)
    tabs = pl.read_excel(path, engine="calamine", sheet_id=0, drop_empty_rows=False, read_options={"dtypes": "string"})
    if wanted and wanted not in tabs:
        raise ValueError(f"Tab '{wanted}' not found. Tabs in the file: {', '.join(tabs)}")
    candidates = []        # (columns matched, data rows, -order, tab, header index or None)
    for order, tab in enumerate([wanted] if wanted else list(tabs)):
        df = tabs[tab]
        if _has_required(df.columns, lookup):
            candidates.append((len(_found(df.columns, lookup)), df.height, -order, tab, None))
            continue
        raw = _read_tab(path, tab, header_row=None)
        for i, row in enumerate(raw.head(20).iter_rows()):
            if _has_required(row, lookup):
                candidates.append((len(_found(row, lookup)), raw.height - i - 1, -order, tab, i))
                break
    if not candidates:
        raise ValueError("No tab has the required columns Date, Campaign Name and Sent. "
                         f"Tabs in the file: {', '.join(tabs)}")
    *_, tab, header_at = max(candidates)
    if header_at is None:
        return SheetData(tabs[tab], tab, 1)
    return SheetData(_promote_header(_read_tab(path, tab, header_row=None), header_at), tab, header_at + 1)


def _missing_message(headers, lookup: dict) -> str:
    missing = [c for c in REQUIRED if c not in _found(headers, lookup)]
    return f"The file is missing the required column(s): {', '.join(missing)}"


def standardise(df: pl.DataFrame, cfg: dict) -> pl.DataFrame:
    """Keep the known columns under their standard names (first match wins), trim text,
    turn empty cells into nulls. Unknown columns such as 'Open %' are dropped."""
    lookup = lookup_table(cfg["columns"])
    rename: dict[str, str] = {}
    for c in df.columns:
        std = lookup.get(norm(c))
        if std and std not in rename.values():
            rename[c] = std
    df = df.select(list(rename)).rename(rename)
    df = df.with_columns(pl.col(pl.Utf8).str.strip_chars().replace("", None))
    return df.select([c for c in cfg["columns"] if c in df.columns])
