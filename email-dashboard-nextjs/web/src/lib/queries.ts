import "server-only";
import { q } from "./db";
import { FILTER_KEYS, type FilterKey, type Filters, type Period } from "./filters";
import { EMPTY, SUMS, thresholds, withRates, type Totals, type WithRates } from "./metrics";

const DIMS = {
  client: "client", campaign: "campaign_name", domain: "domain", segment: "segment", sender: "sender",
  subject: "subject_line", hour: "send_hour", weekday: "weekday", date: "send_date",
} as const;
export type Dim = keyof typeof DIMS;

/** What a query covers: a date window plus the dashboard filters (and any fixed values). */
export type Scope = { from?: string | null; to?: string | null } & Partial<Record<FilterKey, string[]>>;

export function scopeOf(f: Filters, p: Period | null, prev = false, fixed: Partial<Record<FilterKey, string[]>> = {}): Scope {
  const s: Scope = { from: prev ? p?.prevFrom : p?.from, to: prev ? p?.prevTo : p?.to };
  for (const k of FILTER_KEYS) s[k] = fixed[k] ?? f[k];
  return s;
}

function where(s: Scope): { sql: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (s.from) { params.push(s.from); parts.push(`send_date >= $${params.length}`); }
  if (s.to) { params.push(s.to); parts.push(`send_date <= $${params.length}`); }
  for (const k of FILTER_KEYS) {
    const vals = s[k];
    if (vals && vals.length) { params.push(vals); parts.push(`${DIMS[k]} = ANY($${params.length})`); }
  }
  return { sql: parts.length ? `WHERE ${parts.join(" AND ")}` : "", params };
}

type Row = Totals & Record<string, unknown>;

// ---------------------------------------------------------------- general
export type Bounds = { min: string | null; max: string | null; rows: number; dates: number };

export async function getBounds(): Promise<Bounds> {
  const [r] = await q<Bounds>(`SELECT min(send_date) AS min, max(send_date) AS max, count(*)::int AS rows,
    count(DISTINCT send_date)::int AS dates FROM marts.email_sends`);
  return r;
}

export async function getOptions(): Promise<Record<FilterKey, string[]>> {
  const out = {} as Record<FilterKey, string[]>;
  await Promise.all(FILTER_KEYS.map(async (k) => {
    const rows = await q<{ v: string }>(`SELECT ${DIMS[k]} AS v FROM marts.email_sends GROUP BY 1 ORDER BY sum(sent) DESC LIMIT 2000`);
    out[k] = rows.map((r) => r.v);
  }));
  return out;
}

// ---------------------------------------------------------------- metrics
export async function getTotals(s: Scope): Promise<WithRates> {
  if (s.from === undefined && s.to === undefined) return withRates(EMPTY);
  const w = where(s);
  const [r] = await q<Totals>(`SELECT ${SUMS} FROM marts.email_sends ${w.sql}`, w.params);
  return withRates(r ?? EMPTY);
}

export async function getDaily(s: Scope) {
  const w = where(s);
  const rows = await q<Row & { date: string }>(
    `SELECT send_date AS date, ${SUMS} FROM marts.email_sends ${w.sql} GROUP BY 1 ORDER BY 1`, w.params);
  return rows.map((r) => withRates(r));
}

export async function getBreakdown(s: Scope, dim: Dim, limit = 1000) {
  const w = where(s);
  const rows = await q<Row & { key: string }>(
    `SELECT ${DIMS[dim]}::text AS key, ${SUMS} FROM marts.email_sends ${w.sql}
     GROUP BY 1 ORDER BY sum(sent) DESC NULLS LAST LIMIT ${Math.min(limit, 5000)}`, w.params);
  return rows.map((r) => withRates(r));
}

export async function getCross(s: Scope, a: Dim, b: Dim, limit = 2000) {
  const w = where(s);
  const rows = await q<Row & { a: string; b: string }>(
    `SELECT ${DIMS[a]}::text AS a, ${DIMS[b]}::text AS b, ${SUMS} FROM marts.email_sends ${w.sql}
     GROUP BY 1, 2 ORDER BY sum(sent) DESC LIMIT ${Math.min(limit, 10000)}`, w.params);
  return rows.map((r) => withRates(r));
}

/** Daily numbers of the top-n values of a dimension (by Sent in the window). */
export async function getTrendTop(s: Scope, dim: Dim, n = 8) {
  const top = (await getBreakdown(s, dim, n)).map((r) => r.key);
  if (!top.length) return { keys: [] as string[], rows: [] as (WithRates & { date: string; key: string })[] };
  const w = where(s);
  w.params.push(top);
  const cond = `${w.sql ? `${w.sql} AND` : "WHERE"} ${DIMS[dim]}::text = ANY($${w.params.length})`;
  const rows = await q<Row & { date: string; key: string }>(
    `SELECT send_date AS date, ${DIMS[dim]}::text AS key, ${SUMS} FROM marts.email_sends ${cond}
     GROUP BY 1, 2 ORDER BY 1`, w.params);
  return { keys: top, rows: rows.map((r) => withRates(r)) };
}

export async function getHeat(s: Scope) {
  const w = where(s);
  const rows = await q<Row & { weekday: number; hour: number | null }>(
    `SELECT weekday, send_hour AS hour, ${SUMS} FROM marts.email_sends ${w.sql} GROUP BY 1, 2`, w.params);
  return rows.map((r) => withRates(r));
}

export type SendRow = WithRates & {
  send_date: string; client: string; campaign_name: string; domain: string; segment: string;
  send_time: string | null; send_hour: number | null; sender: string; subject_line: string;
};

export async function getSends(s: Scope, limit = 20000): Promise<SendRow[]> {
  const w = where(s);
  const rows = await q<SendRow>(
    `SELECT send_date, client, campaign_name, domain, segment, to_char(send_time, 'HH24:MI') AS send_time, send_hour,
            sender, subject_line, 1 AS sends, sent, delivered, opens, clicks, unsubs, bounces, abuses
     FROM marts.email_sends ${w.sql} ORDER BY send_date DESC, send_time DESC NULLS LAST LIMIT ${limit}`, w.params);
  return rows.map((r) => withRates(r));
}

export type Alert = { type: "Domain" | "Campaign"; key: string; sent: number; issues: string[] } & WithRates;

/** Domains and campaigns (with enough volume) whose rates break a threshold in the window. */
export async function getAlerts(s: Scope, minSent = 500): Promise<Alert[]> {
  const t = thresholds();
  const [domains, campaigns] = await Promise.all([getBreakdown(s, "domain"), getBreakdown(s, "campaign")]);
  const out: Alert[] = [];
  for (const [type, rows] of [["Domain", domains], ["Campaign", campaigns]] as const) {
    for (const r of rows) {
      if (r.sent < minSent) continue;
      const issues: string[] = [];
      if ((r.bounceRate ?? 0) > t.bounce) issues.push("bounce");
      if ((r.abuseRate ?? 0) > t.abuse) issues.push("abuse");
      if ((r.unsubRate ?? 0) > t.unsub) issues.push("unsub");
      if (issues.length) out.push({ ...r, type, key: r.key, issues });
    }
  }
  return out.sort((a, b) => b.issues.length - a.issues.length || b.sent - a.sent);
}

// ---------------------------------------------------------------- uploads & data quality
export type Upload = {
  id: number; file_name: string; stored_path: string | null; file_size: number | null; tab_name: string | null;
  status: "processing" | "success" | "partial" | "skipped" | "failed"; message: string | null;
  rows_total: number | null; rows_valid: number | null; rows_rejected: number | null; rows_skipped: number | null;
  rows_stored: number | null; dates_in_file: number | null; dates_changed: number | null;
  min_date: string | null; max_date: string | null; duplicate_of: number | null; uploaded_by: string | null;
  started_at: string; finished_at: string | null;
};

export async function getUploads(limit = 500): Promise<Upload[]> {
  return q<Upload>(`SELECT * FROM ops.uploads ORDER BY id DESC LIMIT ${limit}`);
}

export async function getUpload(id: number): Promise<Upload | null> {
  const [r] = await q<Upload>("SELECT * FROM ops.uploads WHERE id = $1", [id]);
  return r ?? null;
}

export async function getLastSuccessfulUpload(): Promise<Upload | null> {
  const [r] = await q<Upload>(
    "SELECT * FROM ops.uploads WHERE status IN ('success','partial') ORDER BY id DESC LIMIT 1");
  return r ?? null;
}

export async function getRejected(id: number) {
  return q<{ row_num: number; error: string; data: Record<string, string | null> }>(
    "SELECT row_num, error, data FROM ops.rejected_rows WHERE upload_id = $1 ORDER BY row_num", [id]);
}

export async function getDateStatus() {
  return q<{ data_date: string; versions: number; current_rows: number; current_upload_id: number;
    first_loaded_at: string; last_changed_at: string }>(
    "SELECT * FROM marts.date_status ORDER BY data_date DESC");
}
