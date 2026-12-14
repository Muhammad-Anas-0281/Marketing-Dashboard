import type { Metadata } from "next";
import { Download } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { filtersToParams, type SearchParams } from "@/lib/filters";
import { fmtInt } from "@/lib/format";
import { loadPage } from "@/lib/page";
import { getSends, getTotals } from "@/lib/queries";

export const metadata: Metadata = { title: "All sends" };
const LIMIT = 5000;

export default async function SendsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="All sends" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const [rows, totals] = await Promise.all([getSends(ctx.scope, LIMIT), getTotals(ctx.scope)]);
  const qs = filtersToParams(ctx.filters).toString();
  return (
    <>
      <PageHeader title="All sends" description="Every send (one row per line of the sheet) with the current numbers">
        <a href={`/api/export/sends${qs ? `?${qs}` : ""}`} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900 dark:text-slate-200">
          <Download className="h-4 w-4" /> Download all {fmtInt(totals.sends)} rows (CSV)
        </a>
      </PageHeader>
      <Filters ctx={ctx} />
      <Card title={`${fmtInt(totals.sends)} sends`} subtitle={totals.sends > LIMIT ? `Showing the latest ${fmtInt(LIMIT)} – use the download for all rows` : undefined}>
        <DataTable rows={rows} pageSize={25} exportName="sends" defaultSort={{ key: "send_date", dir: "desc" }} columns={[
          { key: "send_date", label: "Date", format: "date" }, { key: "send_time", label: "Time" },
          { key: "client", label: "Client", link: { base: "/clients/" } },
          { key: "campaign_name", label: "Campaign", link: { base: "/campaigns/" } },
          { key: "domain", label: "Domain", link: { base: "/domains/" } },
          { key: "segment", label: "Segment" }, { key: "sender", label: "Sender" }, { key: "subject_line", label: "Subject" },
          { key: "sent", label: "Sent", format: "int", bar: true }, { key: "opens", label: "Opens", format: "int" },
          { key: "openRate", label: "Open %", format: "pct", heat: "good" }, { key: "clicks", label: "Clicks", format: "int" },
          { key: "clickRate", label: "Click %", format: "pct", heat: "good" }, { key: "unsubs", label: "Unsubs", format: "int" },
          { key: "bounces", label: "Bounces", format: "int" }, { key: "bounceRate", label: "Bounce %", format: "pct", heat: "bad" },
          { key: "abuses", label: "Abuses", format: "int" },
        ]} />
      </Card>
    </>
  );
}
