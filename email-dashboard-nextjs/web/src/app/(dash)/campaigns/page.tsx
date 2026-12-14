import type { Metadata } from "next";
import { BarChart, BubbleChart, StackedBarChart, TimeSeriesChart } from "@/components/charts";
import { DataTable } from "@/components/data-table";
import { METRIC_COLUMNS } from "@/lib/columns";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { loadPage } from "@/lib/page";
import { getBreakdown, getCross, getTrendTop } from "@/lib/queries";

export const metadata: Metadata = { title: "Campaigns" };

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="Campaigns" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const [rows, trend, byClient] = await Promise.all([
    getBreakdown(ctx.scope, "campaign"), getTrendTop(ctx.scope, "campaign", 6), getCross(ctx.scope, "campaign", "client"),
  ]);
  const dates = [...new Set(trend.rows.map((r) => r.date))].sort();
  const val = (key: string, date: string, f: "sent" | "openRate") => trend.rows.find((r) => r.key === key && r.date === date)?.[f] ?? null;
  const minSent = Math.max(1000, rows.reduce((s, r) => s + r.sent, 0) * 0.005);
  const rated = rows.filter((r) => r.sent >= minSent);
  const top = rows.slice(0, 12).map((r) => r.key);
  const clients = [...new Set(byClient.filter((r) => top.includes(r.a)).map((r) => r.b))];

  return (
    <>
      <PageHeader title="Campaigns" description={`${rows.length} campaigns in ${ctx.period.label.toLowerCase()} · click any campaign for its full dashboard`} />
      <Filters ctx={ctx} />
      {rows.length === 0 ? <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} /> : (
        <div className="space-y-4">
          <Card title="Volume vs engagement" subtitle="Each bubble is a campaign: right = more sent, higher = better open rate, bigger = more clicks">
            <BubbleChart height={380} hrefBase="/campaigns/" xLabel="Sent" yLabel="Open %" sizeLabel="Clicks"
              points={rows.slice(0, 80).map((r) => ({ name: r.key, x: r.sent, y: r.openRate, size: r.clicks }))} />
          </Card>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Top campaigns – daily sent" subtitle="Six biggest campaigns in the period">
              <TimeSeriesChart dates={dates} height={300} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d, "sent")), kind: "bar", stack: "s" }))} />
            </Card>
            <Card title="Top campaigns – daily open rate">
              <TimeSeriesChart dates={dates} height={300} series={trend.keys.map((k) => ({ name: k, values: dates.map((d) => val(k, d, "openRate")), format: "pct" }))} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Best open rate" subtitle={`Campaigns with ≥ ${Math.round(minSent).toLocaleString("en-US")} sent`}>
              <BarChart horizontal height={320} format="pct" hrefBase="/campaigns/" color="#6366f1"
                items={[...rated].sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.openRate }))} />
            </Card>
            <Card title="Best click rate" subtitle={`Campaigns with ≥ ${Math.round(minSent).toLocaleString("en-US")} sent`}>
              <BarChart horizontal height={320} format="pct" hrefBase="/campaigns/" color="#10b981"
                items={[...rated].sort((a, b) => (b.clickRate ?? 0) - (a.clickRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.clickRate }))} />
            </Card>
            <Card title="Highest bounce rate" subtitle="Campaigns to look at first">
              <BarChart horizontal height={320} format="pct" hrefBase="/campaigns/" color="#f43f5e"
                items={[...rated].sort((a, b) => (b.bounceRate ?? 0) - (a.bounceRate ?? 0)).slice(0, 10).map((r) => ({ label: r.key, value: r.bounceRate }))} />
            </Card>
          </div>
          <Card title="Top campaigns by client" subtitle="Emails sent, split by client">
            <StackedBarChart height={340} categories={top}
              series={clients.map((c) => ({ name: c, values: top.map((k) => byClient.find((r) => r.a === k && r.b === c)?.sent ?? 0) }))} />
          </Card>
          <Card title="All campaigns">
            <DataTable rows={rows} exportName="campaigns" pageSize={15}
              columns={[{ key: "key", label: "Campaign", link: { base: "/campaigns/" } }, ...METRIC_COLUMNS]} />
          </Card>
        </div>
      )}
    </>
  );
}
