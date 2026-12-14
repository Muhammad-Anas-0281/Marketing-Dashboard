// Dashboard filters live in the URL (?range=30d&client=EM&client=ATT ...), so every view can be
// bookmarked and shared. Shared by server pages and client components.

export const FILTER_KEYS = ["client", "campaign", "domain", "segment", "sender"] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];

export const FILTER_LABELS: Record<FilterKey, string> = {
  client: "Client", campaign: "Campaign", domain: "Domain", segment: "Segment", sender: "Sender",
};

export const RANGES = [
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "mtd", label: "This month" },
  { key: "pm", label: "Previous month" },
  { key: "all", label: "All data" },
  { key: "custom", label: "Custom range" },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];
export const DEFAULT_RANGE: RangeKey = "30d";

export type Filters = { range: RangeKey; from?: string; to?: string } & Record<FilterKey, string[]>;
export type SearchParams = Record<string, string | string[] | undefined>;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const list = (v: string | string[] | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).filter((s) => s.length > 0 && s.length < 500).slice(0, 200);

export function parseFilters(sp: SearchParams): Filters {
  const rangeParam = typeof sp.range === "string" ? sp.range : undefined;
  const range = (RANGES.find((r) => r.key === rangeParam)?.key ?? DEFAULT_RANGE) as RangeKey;
  const from = typeof sp.from === "string" && ISO.test(sp.from) ? sp.from : undefined;
  const to = typeof sp.to === "string" && ISO.test(sp.to) ? sp.to : undefined;
  const f = { range, from, to } as Filters;
  for (const k of FILTER_KEYS) f[k] = list(sp[k]);
  return f;
}

export function filtersToParams(f: Filters): URLSearchParams {
  const p = new URLSearchParams();
  if (f.range !== DEFAULT_RANGE) p.set("range", f.range);
  if (f.range === "custom") {
    if (f.from) p.set("from", f.from);
    if (f.to) p.set("to", f.to);
  }
  for (const k of FILTER_KEYS) for (const v of f[k]) p.append(k, v);
  return p;
}

export function activeFilterCount(f: Filters): number {
  return FILTER_KEYS.reduce((n, k) => n + (f[k].length ? 1 : 0), 0);
}

// ---- date arithmetic on 'YYYY-MM-DD' strings (UTC, no time-zone surprises) ----
const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => toIso(toMs(d) + n * 86_400_000);
export const daysBetween = (a: string, b: string) => Math.round((toMs(b) - toMs(a)) / 86_400_000);

export type Period = { from: string; to: string; prevFrom: string | null; prevTo: string | null; label: string };

/** Turn the range choice into dates, anchored on the latest date that has data. */
export function resolvePeriod(f: Filters, minDate: string | null, maxDate: string | null): Period | null {
  if (!minDate || !maxDate) return null;
  const end = maxDate;
  let from: string, to: string;
  switch (f.range) {
    case "7d": from = addDays(end, -6); to = end; break;
    case "30d": from = addDays(end, -29); to = end; break;
    case "90d": from = addDays(end, -89); to = end; break;
    case "mtd": from = end.slice(0, 8) + "01"; to = end; break;
    case "pm": {
      const firstThis = end.slice(0, 8) + "01";
      to = addDays(firstThis, -1);
      from = to.slice(0, 8) + "01";
      break;
    }
    case "custom": from = f.from ?? minDate; to = f.to ?? maxDate; break;
    default: from = minDate; to = maxDate;
  }
  if (from > to) [from, to] = [to, from];
  const len = daysBetween(from, to) + 1;
  const hasPrev = f.range !== "all" && addDays(from, -1) >= minDate;
  const label = RANGES.find((r) => r.key === f.range)?.label ?? "";
  return {
    from, to, label,
    prevFrom: hasPrev ? addDays(from, -len) : null,
    prevTo: hasPrev ? addDays(from, -1) : null,
  };
}
