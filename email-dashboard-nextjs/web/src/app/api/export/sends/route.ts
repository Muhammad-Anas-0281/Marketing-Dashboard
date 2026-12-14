import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { parseFilters, resolvePeriod } from "@/lib/filters";
import { getBounds, getSends, scopeOf } from "@/lib/queries";

export const dynamic = "force-dynamic";

const COLS = ["send_date", "client", "campaign_name", "domain", "segment", "send_time", "sender", "subject_line",
  "sent", "delivered", "opens", "clicks", "unsubs", "bounces", "abuses"] as const;

export async function GET(req: NextRequest) {
  if (!(await currentUser())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const sp: Record<string, string | string[]> = {};
  for (const key of new Set(req.nextUrl.searchParams.keys())) {
    const all = req.nextUrl.searchParams.getAll(key);
    sp[key] = all.length > 1 ? all : all[0];
  }
  const filters = parseFilters(sp);
  const bounds = await getBounds();
  const period = resolvePeriod(filters, bounds.min, bounds.max);
  const rows = period ? await getSends(scopeOf(filters, period), 1_000_000) : [];
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    // also neutralise spreadsheet formulas
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [COLS.join(","), ...rows.map((r) => COLS.map((c) => esc((r as Record<string, unknown>)[c])).join(","))].join("\n");
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="sends_${period?.from ?? "all"}_${period?.to ?? ""}.csv"`,
      "cache-control": "no-store",
    },
  });
}
