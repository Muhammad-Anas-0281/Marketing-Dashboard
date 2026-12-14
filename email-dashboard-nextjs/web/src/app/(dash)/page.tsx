import type { Metadata } from "next";
import Link from "next/link";
import { Award, CalendarCheck, Globe, Megaphone, TrendingDown, Users } from "lucide-react";
import { AlertList } from "@/components/alerts";
import { BarChart, DonutChart, FunnelChart, GaugeChart, TimeSeriesChart, TreemapChart } from "@/components/charts";
import { Filters } from "@/components/filters";
import { KpiGrid } from "@/components/kpi-grid";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { thresholds } from "@/lib/metrics";
import { linkWith, loadPage } from "@/lib/page";
import { getAlerts, getBreakdown, getCross, getDaily, getTotals } from "@/lib/queries";

export const metadata: Metadata = { title: "Overview" };

export default async function OverviewPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) {
    return (
      <>
        <PageHeader title="Overview" description="Email performance at a glance" />
        <EmptyState title="No data yet" text="Upload the daily report sheet (.xlsx or .csv) and every dashboard fills in automatically." />
      </>
    );
  }
  const { scope, prevScope } = ctx;
  const [cur, prev, daily, clients, campaigns, domains, tree, alerts] = await Promise.all([
    getTotals(scope), prevScope ? getTotals(prevScope) : null, getDaily(scope),
    getBreakdown(scope, "client"), getBreakdown(scope, "campaign"), getBreakdown(scope, "domain"),
    getCross(scope, "client", "campaign"), getAlerts(scope),
  ]);
  const limits = thresholds();
  const dates = daily.map((d) => d.date);

  const treeData = Object.values(tree.reduce<Record<string, { name: string; value: number; children: { name: string; value: number }[] }>>((acc, r) => {
    acc[r.a] ??= { name: r.a, value: 0, children: [] };
    acc[r.a].value += r.sent;
    acc[r.a].children.push({ name: r.b, value: r.sent });
    return acc;
  }, {}));

  const minSent = Math.max(1000, cur.sent * 0.01);
  const bestCampaign = campaigns.filter((c) => c.sent >= minSent).sort((a, b) => (b.openRate ?? 0) - (a.openRate ?? 0))[0];
  const worstDomain = domains.filter((c) => c.sent >= minSent).sort((a, b) => (b.bounceRate ?? 0) - (a.bounceRate ?? 0))[0];
  const busiest = [...daily].sort((a, b) => b.sent - a.sent)[0];

  return (
    <>
      <PageHeader title="Overview" description={`${ctx.period.label} · ${fmtInt(cur.sends)} sends across ${campaigns.length} campaigns, ${domains.length} domains and ${clients.length} clients`} />
      <Filters ctx={ctx} />
      {cur.sends === 0 ? (
        <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} />
      ) : (
        <div className="space-y-4">
          <KpiGrid cur={cur} prev={prev} daily={daily} keys={["sent", "delivered", "opens", "clicks", "openRate", "clickRate"]} />
          <KpiGrid cur={cur} prev={prev} daily={daily} keys={["ctor", "deliveryRate", "bounceRate", "unsubRate", "abuseRate", "sends"]} />

          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Volume & opens" subtitle="Emails sent per day (bars) with the open rate (line)" className="xl:col-span-2">
              <TimeSeriesChart dates={dates} height={320} series={[
                { name: "Sent", values: daily.map((d) => d.sent), kind: "bar", color: "#c7d2fe" },
                { name: "Open %", values: daily.map((d) => d.openRate), axis: 1, format: "pct", color: "#6366f1" },
              ]} />
            </Card>
            <Card title="Engagement funnel" subtitle="Share of sent at each step">
              <FunnelChart height={320} stages={[
                { label: "Sent", value: cur.sent }, { label: "Delivered", value: cur.delivered },
                { label: "Opened", value: cur.opens }, { label: "Clicked", value: cur.clicks },
              ]} />
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Clicks" subtitle="Click rate (left) and click-to-open rate (right) per day">
              <TimeSeriesChart dates={dates} height={280} series={[
                { name: "Click %", values: daily.map((d) => d.clickRate), kind: "area", format: "pct", color: "#10b981" },
                { name: "Click-to-open %", values: daily.map((d) => d.ctor), axis: 1, format: "pct", color: "#0ea5e9" },
              ]} />
            </Card>
            <Card title="Deliverability" subtitle="Bounce and unsub rate (left, with the bounce limit), abuse rate (right)">
              <TimeSeriesChart dates={dates} height={280} series={[
                { name: "Bounce %", values: daily.map((d) => d.bounceRate), format: "pct", color: "#f43f5e", threshold: limits.bounce },
                { name: "Unsub %", values: daily.map((d) => d.unsubRate), format: "pct", color: "#f59e0b" },
                { name: "Abuse %", values: daily.map((d) => d.abuseRate), axis: 1, format: "pct", color: "#8b5cf6" },
              ]} />
            </Card>
            <Card title="Health alerts" subtitle="Domains & campaigns over a limit (≥ 500 sent)" info="Limits can be changed with ALERT_BOUNCE_RATE, ALERT_ABUSE_RATE and ALERT_UNSUB_RATE in .env">
              <AlertList alerts={alerts} limits={limits} max={7} />
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card title="Delivery rate"><GaugeChart value={cur.deliveryRate} label="Delivered ÷ Sent" height={180} bands={[1 - limits.bounce * 2, 1 - limits.bounce]} /></Card>
            <Card title="Open rate"><GaugeChart value={cur.openRate} label="Opens ÷ Sent" max={Math.max(0.5, (cur.openRate ?? 0) * 1.5)} height={180} /></Card>
            <Card title="Click-to-open"><GaugeChart value={cur.ctor} label="Clicks ÷ Opens" max={Math.max(0.1, (cur.ctor ?? 0) * 2)} height={180} /></Card>
            <Card title="Highlights">
              <ul className="space-y-3 text-sm">
                {bestCampaign && <Highlight icon={<Award className="h-4 w-4 text-amber-500" />} label="Best open rate" value={bestCampaign.key} href={linkWith(ctx, `/campaigns/${encodeURIComponent(bestCampaign.key)}`)} note={fmtPct(bestCampaign.openRate)} />}
                {worstDomain && <Highlight icon={<TrendingDown className="h-4 w-4 text-rose-500" />} label="Highest bounce" value={worstDomain.key} href={linkWith(ctx, `/domains/${encodeURIComponent(worstDomain.key)}`)} note={fmtPct(worstDomain.bounceRate)} />}
                {busiest && <Highlight icon={<CalendarCheck className="h-4 w-4 text-sky-500" />} label="Busiest day" value={fmtDate(busiest.date)} note={`${fmtInt(busiest.sent)} sent`} />}
              </ul>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Top campaigns" subtitle="By emails sent · click a bar for details" actions={<MoreLink href={linkWith(ctx, "/campaigns")} icon={<Megaphone className="h-3.5 w-3.5" />} />}>
              <BarChart horizontal height={340} hrefBase="/campaigns/" items={campaigns.slice(0, 10).map((c) => ({ label: c.key, value: c.sent }))} />
            </Card>
            <Card title="Top domains" subtitle="By emails sent · click a bar for details" actions={<MoreLink href={linkWith(ctx, "/domains")} icon={<Globe className="h-3.5 w-3.5" />} />}>
              <BarChart horizontal height={340} color="#0ea5e9" hrefBase="/domains/" items={domains.slice(0, 10).map((c) => ({ label: c.key, value: c.sent }))} />
            </Card>
            <Card title="Share by client" subtitle="Emails sent" actions={<MoreLink href={linkWith(ctx, "/clients")} icon={<Users className="h-3.5 w-3.5" />} />}>
              <DonutChart height={340} hrefBase="/clients/" items={clients.map((c) => ({ label: c.key, value: c.sent }))} />
            </Card>
          </div>

          <Card title="Client → campaign map" subtitle="Box size = emails sent · click a client to zoom in">
            <TreemapChart data={treeData} height={380} />
          </Card>
        </div>
      )}
    </>
  );
}

function Highlight({ icon, label, value, note, href }: { icon: React.ReactNode; label: string; value: string; note: string; href?: string }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="mt-0.5">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-slate-500">{label}</p>
        {href ? <Link href={href} className="block truncate font-medium text-slate-800 hover:text-brand-600 dark:text-slate-100" title={value}>{value}</Link>
          : <p className="truncate font-medium text-slate-800 dark:text-slate-100">{value}</p>}
      </div>
      <span className="num shrink-0 text-xs font-semibold text-slate-600 dark:text-slate-300">{note}</span>
    </li>
  );
}

function MoreLink({ href, icon }: { href: string; icon: React.ReactNode }) {
  return <Link href={href} className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-400">{icon} View all</Link>;
}
