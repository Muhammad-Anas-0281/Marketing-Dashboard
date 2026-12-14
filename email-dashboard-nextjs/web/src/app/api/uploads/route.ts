import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

const MAX = Number(process.env.MAX_UPLOAD_MB ?? 25) * 1024 * 1024;
const OK_EXT = /\.(xlsx|xlsm|xls|csv)$/i;

/** Receives the sheet from the browser and hands it to the ingest service (which checks and stores it). */
export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ detail: "Not signed in" }, { status: 401 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX + 1024 * 1024) {
    return NextResponse.json({ detail: `File is larger than ${MAX / 1024 / 1024} MB` }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.name) return NextResponse.json({ detail: "No file received" }, { status: 400 });
  if (!OK_EXT.test(file.name)) return NextResponse.json({ detail: "Please upload the sheet as .xlsx, .xls, .xlsm or .csv" }, { status: 415 });
  if (file.size > MAX) return NextResponse.json({ detail: `File is larger than ${MAX / 1024 / 1024} MB` }, { status: 413 });

  const body = new FormData();
  body.append("file", file, file.name);
  try {
    const res = await fetch(`${process.env.INGEST_URL ?? "http://ingest:8000"}/uploads`, {
      method: "POST",
      body,
      headers: { "x-ingest-token": process.env.INGEST_TOKEN ?? "", "x-uploaded-by": user },
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    const data = await res.json().catch(() => ({ detail: `Upload service answered ${res.status}` }));
    if (res.status === 401) return NextResponse.json({ detail: "The upload service rejected the dashboard (INGEST_TOKEN mismatch)" }, { status: 502 });
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json({ detail: "The upload service is not reachable. Is the ingest container running?" }, { status: 502 });
  }
}
