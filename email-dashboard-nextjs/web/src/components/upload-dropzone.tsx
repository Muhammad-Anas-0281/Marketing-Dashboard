"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import clsx from "clsx";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Info, Loader2, UploadCloud, XCircle } from "lucide-react";
import { fmtDate, fmtInt } from "@/lib/format";

type Result = {
  upload_id: number; file_name: string; status: "success" | "partial" | "skipped" | "failed"; message: string | null;
  tab: string | null; rows_total: number | null; rows_valid: number | null; rows_rejected: number | null;
  rows_unfinished: number | null; rows_stored: number | null; dates_in_file: number | null; dates_changed: number | null;
  min_date: string | null; max_date: string | null; top_errors: { error: string; rows: number }[];
};

const LOOK = {
  success: { icon: CheckCircle2, title: "Upload complete", tone: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/20 dark:bg-emerald-500/10 dark:text-emerald-200", ic: "text-emerald-500" },
  partial: { icon: AlertCircle, title: "Uploaded – some rows were skipped", tone: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-200", ic: "text-amber-500" },
  skipped: { icon: Info, title: "Nothing new in this file", tone: "border-slate-200 bg-slate-50 text-slate-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-200", ic: "text-slate-400" },
  failed: { icon: XCircle, title: "Upload failed", tone: "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200", ic: "text-rose-500" },
};

export function UploadDropzone({ maxMb }: { maxMb: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState<{ name: string; pct: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  function send(file: File) {
    setResult(null);
    setError(null);
    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file.name)) { setError("Please choose an .xlsx, .xls, .xlsm or .csv file."); return; }
    if (file.size > maxMb * 1024 * 1024) { setError(`The file is larger than ${maxMb} MB.`); return; }
    const fd = new FormData();
    fd.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) => e.lengthComputable && setBusy({ name: file.name, pct: Math.round((e.loaded / e.total) * 100) });
    xhr.onload = () => {
      setBusy(null);
      let data: Result & { detail?: string };
      try { data = JSON.parse(xhr.responseText); } catch { setError(`Unexpected answer from the server (${xhr.status}).`); return; }
      if (xhr.status >= 200 && xhr.status < 300) { setResult(data); router.refresh(); }
      else if (xhr.status === 401) window.location.assign("/login?next=/uploads");
      else setError(typeof data.detail === "string" ? data.detail : `Upload failed (${xhr.status}).`);
    };
    xhr.onerror = () => { setBusy(null); setError("Network error – the upload did not reach the server."); };
    setBusy({ name: file.name, pct: 0 });
    xhr.send(fd);
  }

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f && !busy) send(f); }}
        onClick={() => !busy && input.current?.click()}
        role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && input.current?.click()}
        className={clsx("relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition",
          drag ? "border-brand-500 bg-brand-50 dark:bg-brand-500/10" : "border-slate-300 bg-white hover:border-brand-400 hover:bg-slate-50 dark:border-white/15 dark:bg-slate-900 dark:hover:bg-white/[0.03]",
          busy && "cursor-wait")}>
        <input ref={input} type="file" accept=".xlsx,.xlsm,.xls,.csv" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = ""; }} />
        {busy ? (
          <>
            <Loader2 className="h-10 w-10 animate-spin text-brand-500" />
            <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-100">{busy.pct < 100 ? `Uploading ${busy.name}…` : `Checking and loading ${busy.name}…`}</p>
            <div className="mt-3 h-1.5 w-64 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
              <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${busy.pct}%` }} />
            </div>
          </>
        ) : (
          <>
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
              <UploadCloud className="h-7 w-7" />
            </div>
            <p className="mt-4 text-base font-semibold text-slate-900 dark:text-white">Drop today&apos;s sheet here, or click to choose</p>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Excel (.xlsx, .xls, .xlsm) or CSV · up to {maxMb} MB · the whole sheet every day is fine</p>
          </>
        )}
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" /> {error}
        </div>
      )}

      {result && <ResultCard r={result} />}
    </div>
  );
}

function ResultCard({ r }: { r: Result }) {
  const look = LOOK[r.status] ?? LOOK.failed;
  const Icon = look.icon;
  const stats = r.status === "success" || r.status === "partial" ? [
    { label: "Rows loaded", value: fmtInt(r.rows_valid) },
    { label: "Rows rejected", value: fmtInt(r.rows_rejected) },
    { label: "Unfinished rows", value: fmtInt(r.rows_unfinished), hint: "Campaign written but no numbers yet – picked up on a later upload" },
    { label: "Dates in file", value: fmtInt(r.dates_in_file) },
    { label: "Dates changed", value: fmtInt(r.dates_changed), hint: "Only dates whose numbers changed are stored as a new version" },
    { label: "Rows stored", value: fmtInt(r.rows_stored) },
  ] : [];
  return (
    <div className={clsx("animate-in rounded-2xl border p-5", look.tone)}>
      <div className="flex items-start gap-3">
        <Icon className={clsx("mt-0.5 h-6 w-6 shrink-0", look.ic)} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{look.title}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm opacity-80"><FileSpreadsheet className="h-4 w-4" /> {r.file_name}{r.tab && <> · tab “{r.tab}”</>} · upload #{r.upload_id}</p>
          {r.message && <p className="mt-2 text-sm">{r.message}</p>}
          {r.min_date && <p className="mt-1 text-sm opacity-80">Data from {fmtDate(r.min_date)} to {fmtDate(r.max_date)}</p>}
        </div>
      </div>
      {stats.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map((s) => (
            <div key={s.label} title={s.hint} className="rounded-lg bg-white/70 px-3 py-2 dark:bg-black/20">
              <p className="text-[11px] opacity-70">{s.label}</p>
              <p className="num text-lg font-semibold">{s.value}</p>
            </div>
          ))}
        </div>
      )}
      {r.top_errors?.length > 0 && (
        <div className="mt-4">
          <p className="text-sm font-medium">Why rows were rejected</p>
          <ul className="mt-1.5 space-y-1 text-sm">
            {r.top_errors.map((e) => <li key={e.error} className="flex justify-between gap-3 rounded-md bg-white/60 px-3 py-1.5 dark:bg-black/20"><span>{e.error}</span><span className="num font-medium">{fmtInt(e.rows)} row{e.rows === 1 ? "" : "s"}</span></li>)}
          </ul>
          <a href={`/api/uploads/${r.upload_id}/errors`} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-medium shadow-sm hover:bg-slate-50 dark:bg-white/10 dark:hover:bg-white/20">
            <Download className="h-4 w-4" /> Download the rejected rows (CSV) to fix them in the sheet
          </a>
        </div>
      )}
    </div>
  );
}
