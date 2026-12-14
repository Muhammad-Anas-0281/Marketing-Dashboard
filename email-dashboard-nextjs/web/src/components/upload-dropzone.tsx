"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import clsx from "clsx";
import {
  AlertTriangle, ArrowRight, Check, CheckCircle2, Download, FileSpreadsheet, Info, Loader2, RotateCcw, UploadCloud, XCircle,
} from "lucide-react";
import { fmtBytes, fmtDate, fmtInt } from "@/lib/format";
import { describeUpload, rowsWord, type UploadTone } from "@/lib/upload-describe";

type Result = {
  upload_id: number; file_name: string; status: "success" | "partial" | "skipped" | "failed"; message: string | null;
  tab: string | null; rows_total: number | null; rows_valid: number | null; rows_rejected: number | null;
  rows_unfinished: number | null; rows_stored: number | null; dates_in_file: number | null; dates_changed: number | null;
  min_date: string | null; max_date: string | null; duplicate_of: number | null; top_errors: { error: string; rows: number }[] | null;
};

type State =
  | { kind: "idle" }
  | { kind: "busy"; file: File; pct: number }
  | { kind: "done"; file: File; result: Result }
  | { kind: "error"; file: File | null; message: string };

const TONE: Record<UploadTone, { box: string; icon: typeof CheckCircle2; iconCls: string }> = {
  success: { box: "border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/20 dark:bg-emerald-500/5", icon: CheckCircle2, iconCls: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400" },
  info: { box: "border-sky-200 bg-sky-50/60 dark:border-sky-500/20 dark:bg-sky-500/5", icon: Info, iconCls: "bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400" },
  error: { box: "border-rose-200 bg-rose-50/60 dark:border-rose-500/20 dark:bg-rose-500/5", icon: XCircle, iconCls: "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400" },
};

/** The whole upload flow: choose / drop a file → progress with stages → a clear result with next steps. */
export function UploadPanel({ maxMb }: { maxMb: number }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });

  function pick() {
    if (state.kind !== "busy") input.current?.click();
  }

  function send(file: File) {
    if (!/\.(xlsx|xlsm|xls|csv)$/i.test(file.name)) {
      setState({ kind: "error", file, message: "This is not a spreadsheet. Download the Google Sheet as Microsoft Excel (.xlsx) or CSV and try again." });
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      setState({ kind: "error", file, message: `The file is ${fmtBytes(file.size)}; the limit is ${maxMb} MB.` });
      return;
    }
    const fd = new FormData();
    fd.append("file", file);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.upload.onprogress = (e) => e.lengthComputable && setState({ kind: "busy", file, pct: Math.round((e.loaded / e.total) * 100) });
    xhr.upload.onload = () => setState({ kind: "busy", file, pct: 100 });
    xhr.onload = () => {
      let data: Result & { detail?: string };
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        setState({ kind: "error", file, message: `The server gave an unexpected answer (${xhr.status}). Please try again.` });
        return;
      }
      if (xhr.status === 401) {
        window.location.assign("/login?next=/uploads");
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        setState({ kind: "done", file, result: data });
        router.refresh(); // history, stats and the top bar pick up the new upload
      } else {
        setState({ kind: "error", file, message: typeof data.detail === "string" ? data.detail : `Upload failed (${xhr.status}).` });
      }
    };
    xhr.onerror = () => setState({ kind: "error", file, message: "Network error: the file did not reach the server. Check the connection and try again." });
    setState({ kind: "busy", file, pct: 0 });
    xhr.send(fd);
  }

  const hidden = (
    <input ref={input} type="file" accept=".xlsx,.xlsm,.xls,.csv" className="hidden"
      onChange={(e) => { const f = e.target.files?.[0]; if (f) send(f); e.target.value = ""; }} />
  );

  if (state.kind === "busy") return <><Progress file={state.file} pct={state.pct} />{hidden}</>;
  if (state.kind === "done") {
    return <>{hidden}<ResultCard file={state.file} r={state.result} onAnother={() => { setState({ kind: "idle" }); setTimeout(pick, 0); }} /></>;
  }

  return (
    <div className="space-y-3">
      {hidden}
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) send(f); }}
        onClick={pick} role="button" tabIndex={0} aria-label="Upload the sheet"
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && pick()}
        className={clsx("group relative flex min-h-[280px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed px-6 py-10 text-center transition",
          drag ? "scale-[1.01] border-brand-500 bg-brand-50 dark:bg-brand-500/10"
            : "border-slate-300 bg-white hover:border-brand-400 hover:bg-brand-50/40 dark:border-white/15 dark:bg-slate-900 dark:hover:bg-brand-500/5")}>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(99,102,241,0.08),transparent_60%)]" />
        <div className={clsx("relative flex h-16 w-16 items-center justify-center rounded-2xl transition",
          drag ? "bg-brand-600 text-white" : "bg-brand-50 text-brand-600 group-hover:bg-brand-600 group-hover:text-white dark:bg-brand-500/10 dark:text-brand-400")}>
          <UploadCloud className="h-8 w-8" />
        </div>
        <p className="relative mt-5 text-lg font-semibold text-slate-900 dark:text-white">{drag ? "Drop to upload" : "Drop the daily sheet here"}</p>
        <p className="relative mt-1 text-sm text-slate-500 dark:text-slate-400">or</p>
        <span className="relative mt-2 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-brand-600/30 transition group-hover:bg-brand-500">
          <FileSpreadsheet className="h-4 w-4" /> Choose a file
        </span>
        <p className="relative mt-4 text-xs text-slate-400">Excel (.xlsx, .xls, .xlsm) or CSV · up to {maxMb} MB · upload the whole sheet every time</p>
      </div>
      {state.kind === "error" && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-500/20 dark:bg-rose-500/10 dark:text-rose-200">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
          <div className="flex-1">
            <p className="font-semibold">{state.file ? `“${state.file.name}” was not uploaded` : "Upload failed"}</p>
            <p className="mt-0.5">{state.message}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Progress({ file, pct }: { file: File; pct: number }) {
  const uploading = pct < 100;
  const steps = [
    { label: "Uploading the file", done: !uploading, active: uploading },
    { label: "Checking every row", done: false, active: !uploading },
    { label: "Updating the dashboards", done: false, active: false },
  ];
  return (
    <div className="flex min-h-[280px] flex-col justify-center rounded-2xl border border-slate-200 bg-white p-8 dark:border-white/10 dark:bg-slate-900" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
          <FileSpreadsheet className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900 dark:text-white">{file.name}</p>
          <p className="text-xs text-slate-500">{fmtBytes(file.size)}</p>
        </div>
      </div>
      <div className="mt-6 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
        <div className={clsx("h-full rounded-full bg-brand-500 transition-all duration-300", !uploading && "animate-pulse")} style={{ width: `${uploading ? Math.max(pct * 0.6, 3) : 80}%` }} />
      </div>
      <ol className="mt-6 space-y-3">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-3 text-sm">
            <span className={clsx("flex h-6 w-6 items-center justify-center rounded-full",
              s.done ? "bg-emerald-500 text-white" : s.active ? "bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300" : "bg-slate-100 text-slate-400 dark:bg-white/5")}>
              {s.done ? <Check className="h-3.5 w-3.5" /> : s.active ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
            </span>
            <span className={clsx(s.done || s.active ? "text-slate-800 dark:text-slate-100" : "text-slate-400")}>
              {s.label}{s.active && uploading && ` · ${pct}%`}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ResultCard({ file, r, onAnother }: { file: File; r: Result; onAnother: () => void }) {
  const d = describeUpload({ ...r, rows_unfinished: r.rows_unfinished });
  const look = TONE[d.tone];
  const Icon = look.icon;
  const loaded = r.status === "success" || r.status === "partial";
  const rejected = r.rows_rejected ?? 0;
  const unfinished = r.rows_unfinished ?? 0;
  const stats = loaded ? [
    { label: "Dates updated", value: `${fmtInt(r.dates_changed)} of ${fmtInt(r.dates_in_file)}` },
    { label: "Rows loaded", value: fmtInt(r.rows_valid) },
    { label: "Rows to fix", value: fmtInt(rejected), warn: rejected > 0 },
    { label: "Data covers", value: r.min_date ? `${fmtDate(r.min_date, false)} – ${fmtDate(r.max_date, false)}` : "–" },
  ] : [];

  return (
    <div className={clsx("animate-in rounded-2xl border p-6", look.box)} aria-live="polite">
      <div className="flex items-start gap-4">
        <div className={clsx("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl", look.iconCls)}>
          <Icon className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{d.title}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{d.detail}</p>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span className="truncate">{file.name}</span>
            {r.tab && <span>· tab “{r.tab}”</span>}
            <span>· upload #{r.upload_id}</span>
          </p>
        </div>
      </div>

      {stats.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-xl bg-white/80 px-4 py-3 ring-1 ring-slate-200/70 dark:bg-white/5 dark:ring-white/10">
              <p className="text-[11px] font-medium text-slate-500">{s.label}</p>
              <p className={clsx("num mt-0.5 text-lg font-semibold", s.warn ? "text-amber-600 dark:text-amber-400" : "text-slate-900 dark:text-white")}>{s.value}</p>
            </div>
          ))}
        </div>
      )}

      {rejected > 0 && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm dark:border-amber-500/20 dark:bg-amber-500/10">
          <p className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4" /> {rowsWord(rejected)} in the sheet {rejected === 1 ? "has" : "have"} a problem and {rejected === 1 ? "was" : "were"} not loaded
          </p>
          <ul className="mt-2 space-y-1 text-amber-900/90 dark:text-amber-100/90">
            {(r.top_errors ?? []).map((e) => <li key={e.error} className="flex justify-between gap-3"><span>• {e.error}</span><span className="num shrink-0">{rowsWord(e.rows)}</span></li>)}
          </ul>
          <p className="mt-2 text-xs text-amber-800/80 dark:text-amber-200/70">Everything else was loaded. Fix these rows in the Google Sheet and upload it again; they are picked up automatically.</p>
        </div>
      )}
      {unfinished > 0 && (
        <p className="mt-3 flex items-start gap-2 text-xs text-slate-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {rowsWord(unfinished)} {unfinished === 1 ? "has" : "have"} a campaign but no numbers yet; {unfinished === 1 ? "it loads" : "they load"} once the numbers are filled in.
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2">
        {loaded && (
          <Link href="/" className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-500">
            Open the dashboard <ArrowRight className="h-4 w-4" />
          </Link>
        )}
        <button onClick={onAnother} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/5">
          <RotateCcw className="h-4 w-4" /> {r.status === "failed" ? "Try another file" : "Upload another file"}
        </button>
        {rejected > 0 && (
          <a href={`/api/uploads/${r.upload_id}/errors`} className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-50 dark:border-amber-500/30 dark:bg-transparent dark:text-amber-300">
            <Download className="h-4 w-4" /> Rows to fix (CSV)
          </a>
        )}
      </div>
    </div>
  );
}
