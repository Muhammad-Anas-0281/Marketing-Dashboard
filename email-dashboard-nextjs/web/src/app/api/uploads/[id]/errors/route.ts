import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getRejected, getUpload } from "@/lib/queries";
import { contentDisposition } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/** The rows of an upload that were not loaded, with the reason, as CSV (opens in Excel). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Bad id" }, { status: 400 });
  const up = await getUpload(id);
  if (!up) return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  const rows = await getRejected(id);
  const ORDER = ["send_date", "client", "campaign_name", "domain", "segment", "send_time", "sender", "subject_line",
    "sent", "opens", "clicks", "unsubs", "bounces", "abuses", "hour"];
  const rank = (c: string) => (ORDER.includes(c) ? ORDER.indexOf(c) : ORDER.length);
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r.data ?? {})))].sort((a, b) => rank(a) - rank(b));
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const csv = [["sheet_row", "problem", ...cols].map(esc).join(","),
    ...rows.map((r) => [r.row_num, r.error, ...cols.map((c) => r.data?.[c])].map(esc).join(","))].join("\n");
  const base = up.file_name.replace(/\.[^.]+$/, "");
  return new NextResponse("\ufeff" + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": contentDisposition(`${base} - rejected rows (upload ${id}).csv`),
      "cache-control": "no-store",
    },
  });
}
