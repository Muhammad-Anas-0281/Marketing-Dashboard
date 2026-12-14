import Link from "next/link";
import { Suspense } from "react";
import { Clock, Database, UploadCloud } from "lucide-react";
import { Sidebar } from "@/components/sidebar";
import { LogoutButton, ThemeToggle } from "@/components/top-actions";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { getBounds, getLastSuccessfulUpload } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function DashLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [bounds, last] = await Promise.all([getBounds(), getLastSuccessfulUpload()]);
  return (
    <div className="min-h-screen">
      <Suspense><Sidebar /></Suspense>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-end gap-2 border-b border-slate-200/80 bg-white/80 px-4 backdrop-blur sm:px-6 dark:border-white/5 dark:bg-slate-950/80">
          <div className="mr-auto hidden items-center gap-4 pl-10 text-xs text-slate-500 sm:flex lg:pl-0 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Database className="h-3.5 w-3.5" />
              {bounds.min ? <>Data {fmtDate(bounds.min)} – {fmtDate(bounds.max)} · {bounds.rows.toLocaleString("en-US")} sends</> : "No data yet"}
            </span>
            {last && (
              <span className="hidden items-center gap-1.5 md:inline-flex">
                <Clock className="h-3.5 w-3.5" /> Last upload {fmtDateTime(last.finished_at ?? last.started_at)}
              </span>
            )}
          </div>
          <Link href="/uploads" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-brand-500">
            <UploadCloud className="h-3.5 w-3.5" /> Upload
          </Link>
          <ThemeToggle />
          <LogoutButton user={user} />
        </header>
        <main className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
