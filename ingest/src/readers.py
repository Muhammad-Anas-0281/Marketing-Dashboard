"""Read Excel/CSV files as text and rename their headers to standard column names."""
import re
from pathlib import Path

import polars as pl
import yaml

from .schemas import REQUIRED

SUPPORTED = (".xlsx", ".xlsm", ".xls", ".csv")


def load_config(map_path: Path) -> dict:
    return yaml.safe_load(map_path.read_text())


def norm(header: object) -> str:
    """Header comparison key: lower case, single spaces, no surrounding spaces."""
    return re.sub(r"\s+", " ", str(header or "")).strip().lower()


def _lookup(mapping: dict) -> dict[str, str]:
    return {norm(alias): std for std, aliases in mapping.items() for alias in aliases}


def _matched(columns: list[str], lookup: dict) -> int:
    """How many different standard columns these headers provide (required or not)."""
    return len({lookup[norm(c)] for c in columns if c is not None and norm(c) in lookup})


def _score(columns: list[str], kind: str, lookup: dict) -> int:
    """How many required standard columns these headers provide."""
    found = {lookup[norm(c)] for c in columns if norm(c) in lookup}
    return len(found & set(REQUIRED[kind]))


def _read_sheet(path: Path, sheet: str, header_row: int | None = 0) -> pl.DataFrame:
    return pl.read_excel(path, engine="calamine", sheet_name=sheet,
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


def read_file(path: Path, kind: str, config: dict) -> pl.DataFrame:
    """Return the data rows of the file with every column as text.

    For Excel, uses the configured tab, or else the tab whose headers match the most
    known columns (ties: more rows wins). A workbook can hold several tabs that look
    alike (a raw export, report tabs, scratch copies); the real data tab matches best.
    If the headers are not on the first row, the header row is searched for in the
    first 20 rows.
    """
    lookup = _lookup(config[kind])
    need = len(REQUIRED[kind])
    if path.suffix.lower() == ".csv":
        return pl.read_csv(path, infer_schema_length=0, encoding="utf8-lossy", truncate_ragged_lines=True)

    wanted = (config.get("settings") or {}).get("sheet_name") or None
    sheets = pl.read_excel(path, engine="calamine", sheet_id=0, read_options={"dtypes": "string"})
    names = [wanted] if wanted else list(sheets)
    if wanted and wanted not in sheets:
        raise ValueError(f"tab '{wanted}' not found; tabs in file: {list(sheets)}")
    candidates = []  # (columns matched, rows, order, name, header row index or None)
    for order, name in enumerate(names):
        df = sheets[name]
        if _score(df.columns, kind, lookup) == need:
            candidates.append((_matched(df.columns, lookup), df.height, -order, name, None))
            continue
        # headers not on the first row: look for them further down
        raw = _read_sheet(path, name, header_row=None)
        for i, row in enumerate(raw.head(20).iter_rows()):
            if _score([c for c in row if c is not None], kind, lookup) == need:
                candidates.append((_matched(list(row), lookup), raw.height - i - 1, -order, name, i))
                break
    if not candidates:
        raise ValueError(f"no tab with the required columns {REQUIRED[kind]} (tabs: {list(sheets)})")
    _, _, _, name, header_at = max(candidates)
    print(f"  using tab '{name}'")
    if header_at is None:
        return sheets[name]
    return _promote_header(_read_sheet(path, name, header_row=None), header_at)


def standardise(df: pl.DataFrame, kind: str, config: dict) -> pl.DataFrame:
    """Rename known headers, drop unknown columns, trim text, turn '' into null."""
    mapping = config[kind]
    lookup = _lookup(mapping)
    rename: dict[str, str] = {}
    for c in df.columns:
        std = lookup.get(norm(c))
        if std and std not in rename.values():      # first matching column wins
            rename[c] = std
    df = df.select(list(rename)).rename(rename)
    df = df.with_columns(pl.col(pl.Utf8).str.strip_chars().replace("", None))
    return df.select([c for c in mapping if c in df.columns])
