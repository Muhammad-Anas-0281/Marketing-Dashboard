import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BarChart, DonutChart, FunnelChart, TimeSeriesChart } from "./charts";
import { DataTable } from "./data-table";
import { COMPACT_METRIC_COLUMNS, type Column } from "@/lib/columns";
import { Filters } from "./filters";
import { KpiGrid } from "./kpi-grid";
import { Badge, Card, EmptyState } from "./ui";
import type { FilterKey } from "@/lib/filters";
import { fmtInt } from "@/lib/format";
import { thresholds } from "@/lib/metrics";
import { linkWith, type PageCtx } from "@/lib/page";
import { getBreakdown, getDaily, getSends, getTotals, type Dim } from "@/lib/queries";

const DIM_INFO: Record<string, { label: string; plural: string; href?: string }> = {
  campaign: { label: "Campaign", plural: "Campaigns", href: "/campaigns/" },
  domain: { label: "Domain", plural: "Domains", href: "/domains/" },
  client: { label: "Client", plural: "Clients", href: "/clients/" },
  segment: { label: "Segment", plural: "Segments" },
  sender: { label: "Sender", plural: "Senders" },
  subject: { label: "Subject line", plural: "Subject lines" },
};

/** Detail page for one campaign / domain / client. */
export async function DetailView({ ctx, dim, name, backHref, breakdowns }: {
  ctx: PageCtx; dim: FilterKey; name: string; backHref: string; breakdowns: Dim[];
}) {
  const info = DIM_INFO[dim];
  const header = (
    <div className="mb-5">
      <Link href={linkWith(ctx, backHref)} className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-brand-600">
        <ArrowLeft className="h-3.5 w-3.5" /> All {info.plural.toLowerCase()}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="break-all text-xl font-semibold tracking-tight text-slate-900 dark:text-white">{name}</h1>
        <Badge tone="brand">{info.label}</Badge>
      </div>
    </div>
  );
  if (!ctx.period) return <>{header}<EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;

  const { scope, prevScope } = ctx;
  const [cur, prev, daily, sends, ...parts] = await Promise.all([
    getTotals(scope), prevScope ? getTotals(prevScope) : null, getDaily(scope), getSends(scope, 1000),
    ...breakdowns.map((b) => getBreakdown(scope, b, 500)),
  ]);
  const limits = thresholds();
  const dates = daily.map((d) => d.date);

  return (
    <>
      {header}
      <Filters ctx={ctx} hide={[dim]} />
      {cur.sends === 0 ? (
        <EmptyState title={`No sends for this ${info.label.toLowerCase()} in the selected period`} text="Try a longer date range (e.g. All data) or remove filters." action={false} />
      ) : (
        <div className="space-y-4">
          <KpiGrid cur={cur} prev={prev} daily={daily} className="grid-cols-2 md:grid-cols-4"
            keys={["sent", "opens", "openRate", "clickRate", "ctor", "bounceRate", "unsubRate", "abuseRate"]} />
          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Daily volume & opens" subtitle={`${fmtInt(cur.sends)} sends in ${daily.length} days`} className="xl:col-span-2">
              <TimeSeriesChart dates={dates} height={300} series={[
                { name: "Sent", values: daily.map((d) => d.sent), kind: "bar", color: "#c7d2fe" },
                { name: "Open %", values: daily.map((d) => d.openRate), axis: 1, format: "pct", color: "#6366f1" },
              ]} />
            </Card>
            <Card title="Funnel">
              <FunnelChart height={300} stages={[
                { label: "Sent", value: cur.sent }, { label: "Delivered", value: cur.delivered },
                { label: "Opened", value: cur.opens }, { label: "Clicked", value: cur.clicks },
              ]} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Clicks" subtitle="Click rate (left) and click-to-open rate (right) per day">
              <TimeSeriesChart dates={dates} height={260} series={[
                { name: "Click %", values: daily.map((d) => d.clickRate), kind: "area", format: "pct", color: "#10b981" },
                { name: "Click-to-open %", values: daily.map((d) => d.ctor), axis: 1, format: "pct", color: "#0ea5e9" },
              ]} />
            </Card>
            <Card title="Deliverability" subtitle="Bounce and unsub rate (left, with the bounce limit), abuse rate (right)">
              <TimeSeriesChart dates={dates} height={260} series={[
                { name: "Bounce %", values: daily.map((d) => d.bounceRate), format: "pct", color: "#f43f5e", threshold: limits.bounce },
                { name: "Unsub %", values: daily.map((d) => d.unsubRate), format: "pct", color: "#f59e0b" },
                { name: "Abuse %", values: daily.map((d) => d.abuseRate), axis: 1, format: "pct", color: "#8b5cf6" },
              ]} />
            </Card>
          </div>
          {breakdowns.map((b, i) => {
            const rows = parts[i];
            const bi = DIM_INFO[b];
            const keyCol: Column = { key: "key", label: bi.label, link: bi.href ? { base: bi.href } : undefined };
            return (
              <div key={b} className="grid gap-4 xl:grid-cols-3">
                <Card title={`${bi.plural} by sent`} subtitle={`${rows.length} ${bi.plural.toLowerCase()}`}>
                  {rows.length <= 6
                    ? <DonutChart height={300} hrefBase={bi.href} items={rows.map((r) => ({ label: r.key, value: r.sent }))} />
                    : <BarChart horizontal height={300} hrefBase={bi.href} items={rows.slice(0, 10).map((r) => ({ label: r.key, value: r.sent }))} />}
                </Card>
                <Card title={`${bi.plural} performance`} className="xl:col-span-2">
                  <DataTable rows={rows} columns={[keyCol, ...COMPACT_METRIC_COLUMNS]} pageSize={8} exportName={`${name}-${bi.plural}`.replace(/\W+/g, "_")} />
                </Card>
              </div>
            );
          })}
          <Card title="Individual sends" subtitle={sends.length >= 1000 ? "Latest 1,000 sends" : `${sends.length} sends`}>
            <DataTable rows={sends} pageSize={10} exportName={`${name}-sends`.replace(/\W+/g, "_")} defaultSort={{ key: "send_date", dir: "desc" }}
              columns={[
                { key: "send_date", label: "Date", format: "date" }, { key: "send_time", label: "Time" },
                ...(["client", "campaign_name", "domain", "segment", "sender"] as const)
                  .filter((c) => !(dim === "campaign" && c === "campaign_name") && c !== dim)
                  .map((c) => ({ key: c, label: c === "campaign_name" ? "Campaign" : c[0].toUpperCase() + c.slice(1) })),
                { key: "subject_line", label: "Subject" },
                { key: "sent", label: "Sent", format: "int", bar: true }, { key: "openRate", label: "Open %", format: "pct" },
                { key: "clickRate", label: "Click %", format: "pct" }, { key: "bounceRate", label: "Bounce %", format: "pct" },
              ]} />
          </Card>
        </div>
      )}
    </>
  );
}
