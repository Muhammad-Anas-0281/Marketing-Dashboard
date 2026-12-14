const intFmt = new Intl.NumberFormat("en-US");
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function fmtInt(v: number | null | undefined): string {
  return v == null ? "–" : intFmt.format(Math.round(v));
}

export function fmtCompact(v: number | null | undefined): string {
  if (v == null) return "–";
  return Math.abs(v) < 10_000 ? intFmt.format(Math.round(v)) : compactFmt.format(v);
}

/** 0.3165 -> "31.65%". Small rates get more decimals so 0.0004 is not shown as 0.00%. */
export function fmtPct(v: number | null | undefined, digits?: number): string {
  if (v == null || !Number.isFinite(v)) return "–";
  const d = digits ?? (Math.abs(v) < 0.001 && v !== 0 ? 3 : 2);
  return `${(v * 100).toFixed(d)}%`;
}

export function fmtDelta(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return "";
  const s = (v * 100).toFixed(Math.abs(v) < 0.1 ? 1 : 0);
  return `${v > 0 ? "+" : ""}${s}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** '2026-09-02' -> '2 Sep 2026' (no time-zone shifts: parsed as text). */
export function fmtDate(iso: string | null | undefined, withYear = true): string {
  if (!iso) return "–";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ""}`;
}

export function fmtDateTime(v: string | Date | null | undefined): string {
  if (!v) return "–";
  const d = typeof v === "string" ? new Date(v) : v;
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function fmtBytes(n: number | null | undefined): string {
  if (!n) return "–";
  if (n < 1024) return `${n} B`;
  return n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
