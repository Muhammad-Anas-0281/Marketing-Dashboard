"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import clsx from "clsx";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import type { Column } from "@/lib/columns";
import { fmtCompact, fmtDate, fmtInt, fmtPct } from "@/lib/format";

export type { Column };

type Row = Record<string, unknown>;

function display(v: unknown, f: Column["format"]): string {
  if (v == null || v === "") return "–";
  switch (f) {
    case "int": return fmtInt(Number(v));
    case "compact": return fmtCompact(Number(v));
    case "pct": return fmtPct(Number(v));
    case "date": return fmtDate(String(v));
    default: return String(v);
  }
}

export function DataTable({ rows, columns, defaultSort, pageSize = 15, searchable = true, exportName, maxHeight, emptyText = "No rows" }: {
  rows: Row[]; columns: Column[]; defaultSort?: { key: string; dir: "asc" | "desc" }; pageSize?: number;
  searchable?: boolean; exportName?: string; maxHeight?: number; emptyText?: string;
}) {
  const sp = useSearchParams();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(defaultSort ?? {
    key: columns.find((c) => c.key === "sent")?.key ?? columns.find((c) => c.format === "int")?.key ?? columns[0].key,
    dir: "desc" as const,
  });
  const [page, setPage] = useState(0);

  const textCols = columns.filter((c) => !c.format || c.format === "text" || c.format === "date").map((c) => c.key);
  const filtered = useMemo(() => {
    const ql = query.trim().toLowerCase();
    const base = ql ? rows.filter((r) => textCols.some((k) => String(r[k] ?? "").toLowerCase().includes(ql))) : rows;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...base].sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir;
    });
  }, [rows, query, sort, textCols]);

  const stats = useMemo(() => {
    const out: Record<string, { min: number; max: number }> = {};
    for (const c of columns) {
      if (!c.bar && !c.heat) continue;
      const vals = rows.map((r) => r[c.key]).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
      out[c.key] = { min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0 };
    }
    return out;
  }, [rows, columns]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const shown = filtered.slice(cur * pageSize, (cur + 1) * pageSize);
  const qs = sp.toString();

  function toggleSort(key: string) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "desc" ? "asc" : "desc" } : { key, dir: "desc" }));
    setPage(0);
  }

  function exportCsv() {
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s; // no spreadsheet formulas
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = [columns.map((c) => esc(c.label)).join(","),
      ...filtered.map((r) => columns.map((c) => esc(c.format === "pct" && typeof r[c.key] === "number" ? (r[c.key] as number) * 100 : r[c.key])).join(","))];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${exportName ?? "export"}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  function cellStyle(c: Column, v: unknown): React.CSSProperties | undefined {
    if (typeof v !== "number" || !stats[c.key]) return undefined;
    const { min, max } = stats[c.key];
    const pos = max === min ? 0 : (v - min) / (max - min);
    if (c.heat) {
      const color = c.heat === "good" ? "16,185,129" : "244,63,94";
      return { backgroundColor: `rgba(${color},${(0.04 + pos * 0.22).toFixed(3)})` };
    }
    if (c.bar) {
      const w = max ? Math.max(0, (v / max) * 100) : 0;
      return { backgroundImage: `linear-gradient(to left, rgba(99,102,241,0.13) ${w}%, transparent ${w}%)` };
    }
    return undefined;
  }

  return (
    <div>
      {(searchable || exportName) && (
        <div className="mb-3 flex items-center gap-2">
          {searchable && (
            <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 sm:max-w-xs dark:border-white/10 dark:bg-white/5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder={`Search ${rows.length.toLocaleString("en-US")} rows…`}
                className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400" />
            </div>
          )}
          <span className="ml-auto text-xs text-slate-400">{filtered.length.toLocaleString("en-US")} rows</span>
          {exportName && (
            <button onClick={exportCsv} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
          )}
        </div>
      )}
      <div className="overflow-auto rounded-xl border border-slate-100 dark:border-white/5" style={maxHeight ? { maxHeight } : undefined}>
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-xs text-slate-500 dark:bg-slate-800/80 dark:text-slate-400">
            <tr>
              {columns.map((c) => {
                const numeric = c.format && c.format !== "text" && c.format !== "date";
                return (
                  <th key={c.key} className={clsx("whitespace-nowrap px-3 py-2.5 font-medium", numeric ? "text-right" : "text-left")}>
                    <button onClick={() => toggleSort(c.key)} className={clsx("inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white", sort.key === c.key && "text-slate-900 dark:text-white")}>
                      {c.label}
                      {sort.key === c.key && (sort.dir === "desc" ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/5">
            {shown.length === 0 && (
              <tr><td colSpan={columns.length} className="px-3 py-10 text-center text-sm text-slate-400">{emptyText}</td></tr>
            )}
            {shown.map((r, i) => (
              <tr key={i} className="transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
                {columns.map((c) => {
                  const v = r[c.key];
                  const numeric = c.format && c.format !== "text" && c.format !== "date";
                  const text = display(v, c.format);
                  const linkVal = c.link ? r[c.link.key ?? c.key] : null;
                  return (
                    <td key={c.key} style={cellStyle(c, v)}
                      className={clsx("px-3 py-2", numeric ? "num whitespace-nowrap text-right text-slate-700 dark:text-slate-300" : "text-slate-700 dark:text-slate-200",
                        !c.wrap && !numeric && "max-w-[22rem] truncate")} title={!numeric ? text : undefined}>
                      {c.link && linkVal != null ? (
                        <Link className="font-medium text-brand-600 hover:underline dark:text-brand-400"
                          href={`${c.link.base}${encodeURIComponent(String(linkVal))}${c.link.keepFilters !== false && qs ? `?${qs}` : ""}`}>{text}</Link>
                      ) : text}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-500">
          <span>Page {cur + 1} of {pages}</span>
          <button aria-label="Previous page" disabled={cur === 0} onClick={() => setPage(cur - 1)} className="rounded-md border border-slate-200 p-1 disabled:opacity-40 dark:border-white/10"><ChevronLeft className="h-3.5 w-3.5" /></button>
          <button aria-label="Next page" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)} className="rounded-md border border-slate-200 p-1 disabled:opacity-40 dark:border-white/10"><ChevronRight className="h-3.5 w-3.5" /></button>
        </div>
      )}
    </div>
  );
}
