import type { Metadata } from "next";
import { AlertList } from "@/components/alerts";
import { BarChart, BubbleChart, RadarChart, TimeSeriesChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { METRIC_COLUMNS } from "@/lib/columns";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { fmtPct } from "@/lib/format";
import { thresholds } from "@/lib/metrics";
import { loadPage } from "@/lib/page";
import { getAlerts, getBreakdown, getTrendTop } from "@/lib/queries";

export const metadata: Metadata = { title: "Domains" };

export default async function DomainsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="Domains" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const [rows, trend, alerts] = await Promise.all([
    getBreakdown(ctx.scope, "domain"), getTrendTop(ctx.scope, "domain", 6), getAlerts(ctx.scope),
  ]);
  const limits = thresholds();
  const domainAlerts = alerts.filter((a) => a.type === "Domain");
  const dates = [...new Set(trend.rows.map((r) => r.date))].sort();
  const val = (key: string, date: string, f: "sent" | "bounceRate" | "openRate") => trend.rows.find((r) => r.key === key && r.date === date)?.[f] ?? null;
  const top5 = rows.slice(0, 5);
  const maxOf = (f: "openRate" | "clickRate" | "ctor" | "deliveryRate") => Math.max(0.0001, ...top5.map((r) => r[f] ?? 0)) * 1.1;

  return (
    <>
      <PageHeader title="Domains" description={`${rows.length} sending domains · health against limits bounce ${fmtPct(limits.bounce)}, abuse ${fmtPct(limits.abuse)}, unsub ${fmtPct(limits.unsub)}`} />
      <Filters ctx={ctx} />
      {rows.length === 0 ? <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} /> : (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Domain health" subtitle={`${domainAlerts.length} of ${rows.length} domains over a limit (≥ 500 sent)`}>
              <AlertList alerts={domainAlerts} limits={limits} max={8} />
            </Card>
            <Card title="Volume vs bounce rate" subtitle="Right = more sent, higher = more bounces, bigger = more abuse complaints" className="xl:col-span-2">
              <BubbleChart height={340} hrefBase="/domains/" xLabel="Sent" yLabel="Bounce %" sizeLabel="Abuses"
                points={rows.slice(0, 80).map((r) => ({ name: r.key, x: r.sent, y: r.bounceRate, size: r.abuses + 1 }))} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Top domains – daily bounce rate" subtitle="Six biggest domains, with the bounce limit">
              <TimeSeriesChart dates={dates} height={300} series={trend.keys.map((k, i) => ({
                name: k, values: dates.map((d) => val(k, d, "bounceRate")), format: "pct", threshold: i === 0 ? limits.bounce : undefined,
              }))} />
            </Card>
            <Card title="Top domains – daily sent">
              <TimeSeriesChart dates={dates} height={300} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d, "sent")), kind: "area", stack: "s" }))} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Top 5 domains compared" subtitle="Engagement and delivery profile">
              <RadarChart height={320}
                indicators={[{ name: "Open %", max: maxOf("openRate") }, { name: "Click %", max: maxOf("clickRate") }, { name: "CTOR", max: maxOf("ctor") }, { name: "Delivery %", max: maxOf("deliveryRate") }]}
                series={top5.map((r) => ({ name: r.key, values: [r.openRate ?? 0, r.clickRate ?? 0, r.ctor ?? 0, r.deliveryRate ?? 0] }))} />
            </Card>
            <Card title="Highest bounce rate" subtitle="Domains with ≥ 500 sent">
              <BarChart horizontal height={320} format="pct" hrefBase="/domains/" color="#f43f5e"
                items={rows.filter((r) => r.sent >= 500).sort((a, b) => (b.bounceRate ?? 0) - (a.bounceRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.bounceRate }))} />
            </Card>
            <Card title="Best open rate" subtitle="Domains with ≥ 500 sent">
              <BarChart horizontal height={320} format="pct" hrefBase="/domains/" color="#6366f1"
                items={rows.filter((r) => r.sent >= 500).sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.openRate }))} />
            </Card>
          </div>
          <Card title="All domains">
            <DataTable rows={rows} exportName="domains" pageSize={15}
              columns={[{ key: "key", label: "Domain", link: { base: "/domains/" } }, ...METRIC_COLUMNS]} />
          </Card>
        </div>
      )}
    </>
  );
}
