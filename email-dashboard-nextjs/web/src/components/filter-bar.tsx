"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { CalendarDays, Check, ChevronDown, Loader2, RotateCcw, Search, X } from "lucide-react";
import {
  FILTER_KEYS, FILTER_LABELS, RANGES, filtersToParams, parseFilters,
  type FilterKey, type Filters, type RangeKey,
} from "@/lib/filters";
import { fmtDate } from "@/lib/format";
import { RefreshButton } from "./refresh-button";

type Props = {
  options: Record<FilterKey, string[]>;
  period: { from: string; to: string; prevFrom: string | null; prevTo: string | null } | null;
  bounds: { min: string | null; max: string | null };
  hide?: FilterKey[];
};

export function FilterBar({ options, period, bounds, hide = [] }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();

  const filters = useMemo(() => {
    const obj: Record<string, string | string[]> = {};
    for (const key of new Set(sp.keys())) {
      const all = sp.getAll(key);
      obj[key] = all.length > 1 ? all : all[0];
    }
    return parseFilters(obj);
  }, [sp]);

  function apply(next: Filters) {
    const qs = filtersToParams(next).toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  const keys = FILTER_KEYS.filter((k) => !hide.includes(k));
  const active = keys.filter((k) => filters[k].length > 0);

  return (
    <div className="mb-5 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <CalendarDays className="ml-1.5 h-4 w-4 text-slate-400" />
          <select aria-label="Date range" value={filters.range}
            onChange={(e) => apply({ ...filters, range: e.target.value as RangeKey,
              from: filters.from ?? period?.from, to: filters.to ?? period?.to })}
            className="cursor-pointer bg-transparent py-1 pl-1 pr-1 text-sm font-medium text-slate-700 outline-none dark:text-slate-200">
            {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          {filters.range === "custom" && (
            <div className="flex items-center gap-1 border-l border-slate-200 pl-2 dark:border-white/10">
              <input type="date" aria-label="From" value={filters.from ?? period?.from ?? ""} min={bounds.min ?? undefined} max={bounds.max ?? undefined}
                onChange={(e) => e.target.value && apply({ ...filters, from: e.target.value })}
                className="rounded bg-transparent px-1 py-0.5 text-sm text-slate-700 outline-none dark:text-slate-200 dark:[color-scheme:dark]" />
              <span className="text-slate-400">–</span>
              <input type="date" aria-label="To" value={filters.to ?? period?.to ?? ""} min={bounds.min ?? undefined} max={bounds.max ?? undefined}
                onChange={(e) => e.target.value && apply({ ...filters, to: e.target.value })}
                className="rounded bg-transparent px-1 py-0.5 text-sm text-slate-700 outline-none dark:text-slate-200 dark:[color-scheme:dark]" />
            </div>
          )}
        </div>
        {keys.map((k) => (
          <MultiSelect key={k} label={FILTER_LABELS[k]} options={options[k] ?? []} value={filters[k]}
            onChange={(v) => apply({ ...filters, [k]: v })} />
        ))}
        {(active.length > 0 || filters.range !== "30d") && (
          <button onClick={() => apply(parseFilters({}))}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10 dark:hover:text-white">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        )}
        <div className="ml-auto flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-500" />}
          {period && (
            <span className="text-right">
              {fmtDate(period.from)} – {fmtDate(period.to)}
              {period.prevFrom && <span className="hidden 2xl:inline"> · compared with {fmtDate(period.prevFrom, false)} – {fmtDate(period.prevTo, false)}</span>}
            </span>
          )}
          <RefreshButton />
        </div>
      </div>
      {active.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {active.flatMap((k) => filters[k].map((v) => (
            <span key={`${k}:${v}`} className="inline-flex max-w-xs items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2.5 pr-1 text-xs text-brand-700 ring-1 ring-brand-600/15 dark:bg-brand-500/10 dark:text-brand-300">
              <span className="text-brand-500/80">{FILTER_LABELS[k]}:</span>
              <span className="truncate">{v}</span>
              <button aria-label={`Remove ${v}`} onClick={() => apply({ ...filters, [k]: filters[k].filter((x) => x !== v) })}
                className="rounded-full p-0.5 hover:bg-brand-100 dark:hover:bg-brand-500/20"><X className="h-3 w-3" /></button>
            </span>
          )))}
        </div>
      )}
    </div>
  );
}

function MultiSelect({ label, options, value, onChange }: {
  label: string; options: string[]; value: string[]; onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<string[]>(value);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) finish(); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") finish(); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  });

  function finish() {
    setOpen(false);
    setQuery("");
    const changed = draft.length !== value.length || draft.some((d) => !value.includes(d));
    if (changed) onChange(draft);
  }

  const shown = options.filter((o) => o.toLowerCase().includes(query.toLowerCase())).slice(0, 300);
  const toggle = (o: string) => setDraft((d) => (d.includes(o) ? d.filter((x) => x !== o) : [...d, o]));

  return (
    <div ref={ref} className="relative">
      <button onClick={() => (open ? finish() : setOpen(true))}
        className={clsx("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm shadow-sm transition",
          value.length ? "border-brand-300 bg-brand-50 text-brand-700 dark:border-brand-500/40 dark:bg-brand-500/10 dark:text-brand-300"
            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-slate-900 dark:text-slate-300")}>
        {label}
        {value.length > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-semibold text-white">{value.length}</span>}
        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
      </button>
      {open && (
        <div className="absolute left-0 z-30 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white shadow-xl dark:border-white/10 dark:bg-slate-900">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 dark:border-white/5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`}
              className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400" />
          </div>
          <ul className="max-h-72 overflow-y-auto p-1">
            {shown.length === 0 && <li className="px-3 py-6 text-center text-xs text-slate-400">No matches</li>}
            {shown.map((o) => {
              const on = draft.includes(o);
              return (
                <li key={o}>
                  <button onClick={() => toggle(o)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50 dark:hover:bg-white/5">
                    <span className={clsx("flex h-4 w-4 shrink-0 items-center justify-center rounded border",
                      on ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 dark:border-slate-600")}>
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="truncate" title={o}>{o}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between border-t border-slate-100 px-3 py-2 dark:border-white/5">
            <button onClick={() => setDraft([])} className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white">Clear</button>
            <button onClick={finish} className="rounded-md bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-500">Apply</button>
          </div>
        </div>
      )}
    </div>
  );
}
