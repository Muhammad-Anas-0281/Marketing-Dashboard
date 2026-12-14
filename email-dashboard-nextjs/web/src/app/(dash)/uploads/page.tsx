import type { Metadata } from "next";
import clsx from "clsx";
import { CalendarDays, CheckCircle2, Clock, Download, FileStack, History, Info, Repeat, XCircle } from "lucide-react";
import { BarChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { RefreshButton } from "@/components/refresh-button";
import { Tabs } from "@/components/tabs";
import { Badge, Card, PageHeader } from "@/components/ui";
import { UploadPanel } from "@/components/upload-dropzone";
import { fmtBytes, fmtDate, fmtDateTime, fmtInt } from "@/lib/format";
import { getDateStatus, getUploads, type Upload } from "@/lib/queries";
import { describeUpload, rowsWord } from "@/lib/upload-describe";

export const metadata: Metadata = { title: "Upload & history" };

export default async function UploadsPage() {
  const [uploads, dates] = await Promise.all([getUploads(), getDateStatus()]);
  const loaded = uploads.filter((u) => u.status === "success" || u.status === "partial");
  const last = loaded[0];
  const hours = last ? (Date.now() - new Date(last.finished_at ?? last.started_at).getTime()) / 3_600_000 : null;
  const corrected = dates.filter((d) => d.versions > 1);
  const maxMb = Number(process.env.MAX_UPLOAD_MB ?? 25);
  const lastText = hours == null ? "No upload yet" : hours < 1 ? "Less than an hour ago" : hours < 48 ? `${Math.floor(hours)} hours ago` : `${Math.floor(hours / 24)} days ago`;

  return (
    <>
      <PageHeader title="Upload & history" description="Upload the daily sheet; every dashboard updates as soon as it is loaded.">
        <RefreshButton />
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <UploadPanel maxMb={maxMb} />
        </div>
        <Card title="How the daily update works">
          <ol className="space-y-4">
            <Step n={1} title="Download the sheet" text="In Google Sheets: File → Download → Microsoft Excel (.xlsx)." />
            <Step n={2} title="Drop it here" text="Upload the whole sheet every day; the right tab is found automatically." />
            <Step n={3} title="Read the result" text="You see how many dates got new numbers and which rows need fixing." />
          </ol>
          <div className="mt-5 flex gap-2.5 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:bg-white/5 dark:text-slate-300">
            <Repeat className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />
            <p>Uploading again is always safe: changed numbers replace the old ones, nothing is counted twice, and dates that are not in the file stay as they were.</p>
          </div>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={<Clock className="h-4 w-4" />} label="Last upload" value={lastText}
          sub={last ? fmtDateTime(last.finished_at ?? last.started_at) : "Upload the sheet to start"} warn={hours != null && hours > 26} />
        <Stat icon={<CalendarDays className="h-4 w-4" />} label="Dates with data" value={fmtInt(dates.length)}
          sub={dates.length ? `${fmtDate(dates[dates.length - 1].data_date)} – ${fmtDate(dates[0].data_date)}` : "–"} />
        <Stat icon={<History className="h-4 w-4" />} label="Dates corrected later" value={fmtInt(corrected.length)} sub="Numbers changed by a later upload" />
        <Stat icon={<FileStack className="h-4 w-4" />} label="Uploads" value={fmtInt(uploads.length)}
          sub={`${loaded.length} loaded · ${uploads.filter((u) => u.status === "skipped").length} already uploaded · ${uploads.filter((u) => u.status === "failed").length} failed`} />
      </div>

      <Tabs className="mt-6" tabs={[
        {
          key: "history", label: "Upload history", count: uploads.length,
          content: <HistoryList uploads={uploads} />,
        },
        {
          key: "dates", label: "Data by date", count: dates.length,
          content: dates.length === 0 ? <Empty text="Dates appear here after the first upload." /> : (
            <div className="grid gap-4 xl:grid-cols-3">
              <Card title="Rows per date" subtitle="Current numbers, last 60 dates" className="xl:col-span-2">
                <BarChart sortByLabel height={280} color="#0ea5e9" items={[...dates].slice(0, 60).reverse().map((d) => ({ label: fmtDate(d.data_date, false), value: d.current_rows }))} />
              </Card>
              <Card title="Versions per date" subtitle="How often each date's numbers changed">
                <DataTable rows={dates} pageSize={8} searchable={false} defaultSort={{ key: "data_date", dir: "desc" }} columns={[
                  { key: "data_date", label: "Date", format: "date" }, { key: "versions", label: "Versions", format: "int", heat: "bad" },
                  { key: "current_rows", label: "Rows", format: "int" }, { key: "current_upload_id", label: "From upload #", format: "int" },
                ]} />
              </Card>
            </div>
          ),
        },
      ]} />
    </>
  );
}

function HistoryList({ uploads }: { uploads: Upload[] }) {
  if (!uploads.length) return <Empty text="No uploads yet. Your first upload will appear here." />;
  return (
    <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:divide-white/5 dark:border-white/5 dark:bg-slate-900">
      {uploads.map((u) => {
        const d = describeUpload({ ...u, rows_unfinished: u.rows_skipped });
        const rejected = u.rows_rejected ?? 0;
        const Icon = d.tone === "error" ? XCircle : d.tone === "success" ? CheckCircle2 : Info;
        return (
          <li key={u.id} className="flex flex-col gap-3 p-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center dark:hover:bg-white/[0.02]">
            <div className={clsx("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
              d.tone === "error" ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-400"
                : d.tone === "success" ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"
                  : "bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-400")}>
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate font-medium text-slate-900 dark:text-white" title={u.file_name}>{u.file_name}</p>
                <Badge tone={d.tone === "error" ? "red" : d.tone === "success" ? "green" : "blue"}>{d.label}</Badge>
                {rejected > 0 && <Badge tone="amber">{rowsWord(rejected)} to fix</Badge>}
              </div>
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{d.detail}</p>
              <p className="mt-1 text-xs text-slate-400">
                Upload #{u.id} · {fmtDateTime(u.started_at)} · by {u.uploaded_by ?? "–"} · {fmtBytes(u.file_size)}
                {u.tab_name && <> · tab “{u.tab_name}”</>}
                {u.min_date && <> · data {fmtDate(u.min_date)} – {fmtDate(u.max_date)}</>}
              </p>
            </div>
            <div className="flex shrink-0 gap-2 sm:flex-col sm:items-end">
              {u.stored_path && (
                <a href={`/api/uploads/${u.id}/file`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5">
                  <Download className="h-3.5 w-3.5" /> Original file
                </a>
              )}
              {rejected > 0 && (
                <a href={`/api/uploads/${u.id}/errors`} className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 px-2.5 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-500/30 dark:text-amber-300 dark:hover:bg-amber-500/10">
                  <Download className="h-3.5 w-3.5" /> Rows to fix
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Step({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white shadow-sm shadow-brand-600/30">{n}</span>
      <div>
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{text}</p>
      </div>
    </li>
  );
}

function Stat({ icon, label, value, sub, warn }: { icon: React.ReactNode; label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className={clsx("rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-900", warn ? "border-amber-300 dark:border-amber-500/40" : "border-slate-200/80 dark:border-white/5")}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">{icon} {label}</p>
      <p className={clsx("mt-1 text-lg font-semibold", warn ? "text-amber-600 dark:text-amber-400" : "text-slate-900 dark:text-white")}>{value}</p>
      <p className="mt-0.5 truncate text-[11px] text-slate-400" title={sub}>{sub}</p>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-slate-900">{text}</div>;
}
