import type { Metadata } from "next";
import { CalendarDays, Clock, FileStack, History } from "lucide-react";
import { BarChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { Badge, Card, PageHeader, STATUS_TONE } from "@/components/ui";
import { UploadDropzone } from "@/components/upload-dropzone";
import { fmtBytes, fmtDate, fmtDateTime, fmtInt } from "@/lib/format";
import { getDateStatus, getUploads } from "@/lib/queries";

export const metadata: Metadata = { title: "Upload & history" };

export default async function UploadsPage() {
  const [uploads, dates] = await Promise.all([getUploads(), getDateStatus()]);
  const loaded = uploads.filter((u) => u.status === "success" || u.status === "partial");
  const last = loaded[0];
  const hours = last ? (Date.now() - new Date(last.finished_at ?? last.started_at).getTime()) / 3_600_000 : null;
  const corrected = dates.filter((d) => d.versions > 1);
  const maxMb = Number(process.env.MAX_UPLOAD_MB ?? 25);

  return (
    <>
      <PageHeader title="Upload & history" description="Upload the daily report sheet. Each upload is the truth for the dates it contains – corrected numbers replace old ones, nothing is counted twice." />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <UploadDropzone maxMb={maxMb} />
        </div>
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-1">
          <Stat icon={<Clock className="h-4 w-4" />} label="Last successful upload"
            value={hours == null ? "Never" : hours < 1 ? "Less than an hour ago" : hours < 48 ? `${Math.floor(hours)} hours ago` : `${Math.floor(hours / 24)} days ago`}
            sub={last ? fmtDateTime(last.finished_at ?? last.started_at) : "Upload the sheet to start"} warn={hours != null && hours > 26} />
          <Stat icon={<CalendarDays className="h-4 w-4" />} label="Dates with data" value={fmtInt(dates.length)}
            sub={dates.length ? `${fmtDate(dates[dates.length - 1].data_date)} – ${fmtDate(dates[0].data_date)}` : "–"} />
          <Stat icon={<History className="h-4 w-4" />} label="Dates corrected later" value={fmtInt(corrected.length)} sub="Dates whose numbers changed in a later upload" />
          <Stat icon={<FileStack className="h-4 w-4" />} label="Uploads" value={fmtInt(uploads.length)}
            sub={`${loaded.length} loaded · ${uploads.filter((u) => u.status === "skipped").length} unchanged · ${uploads.filter((u) => u.status === "failed").length} failed`} />
        </div>
      </div>

      <Card title="Upload history" subtitle="Every file is kept and can be downloaded again" className="mt-4">
        <div className="overflow-x-auto rounded-xl border border-slate-100 dark:border-white/5">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500 dark:bg-slate-800/80 dark:text-slate-400">
              <tr>
                {["#", "File", "Uploaded", "Status", "Rows loaded", "Rejected", "Dates changed", "Data range", "Details"].map((h) => (
                  <th key={h} className="whitespace-nowrap px-3 py-2.5 font-medium">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
              {uploads.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-slate-400">No uploads yet</td></tr>}
              {uploads.map((u) => (
                <tr key={u.id} className="align-top hover:bg-slate-50/80 dark:hover:bg-white/[0.03]">
                  <td className="num px-3 py-2.5 text-slate-500">{u.id}</td>
                  <td className="max-w-[16rem] px-3 py-2.5">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100" title={u.file_name}>{u.file_name}</p>
                    <p className="text-[11px] text-slate-400">{fmtBytes(u.file_size)}{u.tab_name && <> · tab “{u.tab_name}”</>}</p>
                    <p className="mt-1 flex gap-3 text-xs">
                      {u.stored_path && <a href={`/api/uploads/${u.id}/file`} className="font-medium text-brand-600 hover:underline dark:text-brand-400">Download file</a>}
                      {!!u.rows_rejected && <a href={`/api/uploads/${u.id}/errors`} className="font-medium text-rose-600 hover:underline dark:text-rose-400">Rejected rows</a>}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 dark:text-slate-300">{fmtDateTime(u.started_at)}<p className="text-[11px] text-slate-400">by {u.uploaded_by ?? "–"}</p></td>
                  <td className="px-3 py-2.5"><Badge tone={STATUS_TONE[u.status]}>{u.status === "skipped" ? "unchanged" : u.status}</Badge></td>
                  <td className="num px-3 py-2.5 text-right">{fmtInt(u.rows_valid)}</td>
                  <td className="num px-3 py-2.5 text-right">{u.rows_rejected ? <span className="font-medium text-rose-600 dark:text-rose-400">{fmtInt(u.rows_rejected)}</span> : fmtInt(u.rows_rejected)}</td>
                  <td className="num px-3 py-2.5 text-right">{u.dates_changed != null ? `${fmtInt(u.dates_changed)} / ${fmtInt(u.dates_in_file)}` : "–"}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-slate-600 dark:text-slate-300">{u.min_date ? `${fmtDate(u.min_date)} – ${fmtDate(u.max_date)}` : "–"}</td>
                  <td className="min-w-[16rem] px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">{u.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {dates.length > 0 && (
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <Card title="Rows per date" subtitle="Current version of the last 60 dates" className="xl:col-span-2">
            <BarChart sortByLabel height={260} color="#0ea5e9" items={[...dates].slice(0, 60).reverse().map((d) => ({ label: fmtDate(d.data_date, false), value: d.current_rows }))} />
          </Card>
          <Card title="Versions per date" subtitle="How many times each date's numbers changed">
            <DataTable rows={dates} pageSize={8} searchable={false} defaultSort={{ key: "data_date", dir: "desc" }} columns={[
              { key: "data_date", label: "Date", format: "date" }, { key: "versions", label: "Versions", format: "int", heat: "bad" },
              { key: "current_rows", label: "Rows", format: "int" }, { key: "current_upload_id", label: "From upload", format: "int" },
            ]} />
          </Card>
        </div>
      )}
    </>
  );
}

function Stat({ icon, label, value, sub, warn }: { icon: React.ReactNode; label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className={`rounded-2xl border bg-white p-4 shadow-sm dark:bg-slate-900 ${warn ? "border-amber-300 dark:border-amber-500/40" : "border-slate-200/80 dark:border-white/5"}`}>
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">{icon} {label}</p>
      <p className={`mt-1 text-lg font-semibold ${warn ? "text-amber-600 dark:text-amber-400" : "text-slate-900 dark:text-white"}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}
