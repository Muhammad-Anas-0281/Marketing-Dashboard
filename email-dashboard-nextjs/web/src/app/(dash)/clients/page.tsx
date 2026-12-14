import type { Metadata } from "next";
import { DonutChart, RadarChart, StackedBarChart, TimeSeriesChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { METRIC_COLUMNS } from "@/lib/columns";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { loadPage } from "@/lib/page";
import { getBreakdown, getCross, getTrendTop } from "@/lib/queries";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="Clients" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const [rows, trend, cross] = await Promise.all([
    getBreakdown(ctx.scope, "client"), getTrendTop(ctx.scope, "client", 8), getCross(ctx.scope, "client", "domain"),
  ]);
  const dates = [...new Set(trend.rows.map((r) => r.date))].sort();
  const val = (key: string, date: string, f: "sent" | "openRate") => trend.rows.find((r) => r.key === key && r.date === date)?.[f] ?? null;
  const top = rows.slice(0, 6);
  const maxOf = (f: "openRate" | "clickRate" | "ctor" | "deliveryRate") => Math.max(0.0001, ...top.map((r) => r[f] ?? 0)) * 1.1;
  const clientKeys = rows.slice(0, 12).map((r) => r.key);
  const topDomains = [...new Set(cross.map((r) => r.b))].slice(0, 8);

  return (
    <>
      <PageHeader title="Clients" description={`${rows.length} clients · click a client for its campaigns and domains`} />
      <Filters ctx={ctx} />
      {rows.length === 0 ? <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} /> : (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Share of emails sent">
              <DonutChart height={320} hrefBase="/clients/" items={rows.map((r) => ({ label: r.key, value: r.sent }))} />
            </Card>
            <Card title="Daily sent by client" className="xl:col-span-2">
              <TimeSeriesChart dates={dates} height={320} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d, "sent")), kind: "bar", stack: "s" }))} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Client engagement compared" subtitle="Six biggest clients">
              <RadarChart height={340}
                indicators={[{ name: "Open %", max: maxOf("openRate") }, { name: "Click %", max: maxOf("clickRate") }, { name: "CTOR", max: maxOf("ctor") }, { name: "Delivery %", max: maxOf("deliveryRate") }]}
                series={top.map((r) => ({ name: r.key, values: [r.openRate ?? 0, r.clickRate ?? 0, r.ctor ?? 0, r.deliveryRate ?? 0] }))} />
            </Card>
            <Card title="Daily open rate by client">
              <TimeSeriesChart dates={dates} height={340} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d, "openRate")), format: "pct" }))} />
            </Card>
          </div>
          <Card title="Domain mix per client" subtitle="Share of each client's emails sent from each domain (top 8 domains)">
            <StackedBarChart height={340} percent horizontal categories={clientKeys}
              series={[
                ...topDomains.map((d) => ({ name: d, values: clientKeys.map((c) => cross.find((r) => r.a === c && r.b === d)?.sent ?? 0) })),
                { name: "Other domains", values: clientKeys.map((c) => cross.filter((r) => r.a === c && !topDomains.includes(r.b)).reduce((s, r) => s + r.sent, 0)) },
              ]} />
          </Card>
          <Card title="All clients">
            <DataTable rows={rows} exportName="clients" columns={[{ key: "key", label: "Client", link: { base: "/clients/" } }, ...METRIC_COLUMNS]} />
          </Card>
        </div>
      )}
    </>
  );
}
