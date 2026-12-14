import type { Metadata } from "next";
import { BarChart, DonutChart, TimeSeriesChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { COMPACT_METRIC_COLUMNS, METRIC_COLUMNS } from "@/lib/columns";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { loadPage } from "@/lib/page";
import { getBreakdown, getTrendTop } from "@/lib/queries";

export const metadata: Metadata = { title: "Segments & subjects" };

export default async function SegmentsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="Segments & subjects" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const [segments, subjects, senders, trend] = await Promise.all([
    getBreakdown(ctx.scope, "segment"), getBreakdown(ctx.scope, "subject", 2000), getBreakdown(ctx.scope, "sender"),
    getTrendTop(ctx.scope, "segment", 6),
  ]);
  const dates = [...new Set(trend.rows.map((r) => r.date))].sort();
  const val = (key: string, date: string) => trend.rows.find((r) => r.key === key && r.date === date)?.openRate ?? null;
  const minSent = Math.max(500, subjects.reduce((s, r) => s + r.sent, 0) * 0.002);
  const ratedSubjects = subjects.filter((s) => s.sent >= minSent);

  return (
    <>
      <PageHeader title="Segments & subjects" description="Which audiences, subject lines and senders perform best" />
      <Filters ctx={ctx} />
      {segments.length === 0 ? <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} /> : (
        <div className="space-y-4">
          <h2 className="pt-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Segments</h2>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Emails sent by segment">
              <DonutChart height={300} items={segments.map((r) => ({ label: r.key, value: r.sent }))} />
            </Card>
            <Card title="Open rate by segment">
              <BarChart horizontal height={300} format="pct" items={segments.slice(0, 12).map((r) => ({ label: r.key, value: r.openRate }))} />
            </Card>
            <Card title="Click rate by segment">
              <BarChart horizontal height={300} format="pct" color="#10b981" items={segments.slice(0, 12).map((r) => ({ label: r.key, value: r.clickRate }))} />
            </Card>
          </div>
          <Card title="Daily open rate by segment" subtitle="Six biggest segments">
            <TimeSeriesChart dates={dates} height={280} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d)), format: "pct" }))} />
          </Card>
          <Card title="All segments">
            <DataTable rows={segments} exportName="segments" pageSize={10} columns={[{ key: "key", label: "Segment" }, ...METRIC_COLUMNS]} />
          </Card>

          <h2 className="pt-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Subject lines</h2>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Best subject lines by open rate" subtitle={`Subject lines with ≥ ${Math.round(minSent).toLocaleString("en-US")} sent`}>
              <BarChart horizontal height={340} format="pct" items={[...ratedSubjects].sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.openRate }))} />
            </Card>
            <Card title="Best subject lines by click rate" subtitle={`Subject lines with ≥ ${Math.round(minSent).toLocaleString("en-US")} sent`}>
              <BarChart horizontal height={340} format="pct" color="#10b981" items={[...ratedSubjects].sort((a, b) => (b.clickRate ?? 0) - (a.clickRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.clickRate }))} />
            </Card>
          </div>
          <Card title="All subject lines" subtitle={`${subjects.length} different subject lines`}>
            <DataTable rows={subjects} exportName="subject_lines" pageSize={10} columns={[{ key: "key", label: "Subject line", wrap: true }, ...COMPACT_METRIC_COLUMNS]} />
          </Card>

          <h2 className="pt-3 text-sm font-semibold uppercase tracking-wide text-slate-500">Senders</h2>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Emails sent by sender">
              <BarChart horizontal height={300} color="#0ea5e9" items={senders.slice(0, 10).map((r) => ({ label: r.key, value: r.sent }))} />
            </Card>
            <Card title="Senders performance" className="xl:col-span-2">
              <DataTable rows={senders} exportName="senders" pageSize={8} columns={[{ key: "key", label: "Sender" }, ...COMPACT_METRIC_COLUMNS]} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
