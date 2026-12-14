import type { Metadata } from "next";
import { BarChart, HeatmapChart, TimeSeriesChart } from "@/components/charts";
import { Filters } from "@/components/filters";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import type { SearchParams } from "@/lib/filters";
import { WEEKDAYS, fmtPct } from "@/lib/format";
import { withRates, EMPTY, type Totals } from "@/lib/metrics";
import { loadPage } from "@/lib/page";
import { getHeat } from "@/lib/queries";

export const metadata: Metadata = { title: "Timing" };

const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, "0"));

function sum(rows: Totals[]): Totals {
  return rows.reduce((a, r) => ({
    sends: a.sends + r.sends, sent: a.sent + r.sent, delivered: a.delivered + r.delivered, opens: a.opens + r.opens,
    clicks: a.clicks + r.clicks, unsubs: a.unsubs + r.unsubs, bounces: a.bounces + r.bounces, abuses: a.abuses + r.abuses,
  }), { ...EMPTY });
}

export default async function TimingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await loadPage(searchParams);
  if (!ctx.period) return <><PageHeader title="Timing" /><EmptyState title="No data yet" text="Upload the daily report sheet first." /></>;
  const heat = await getHeat(ctx.scope);
  const withHour = heat.filter((h) => h.hour != null);
  const byHour = HOURS.map((_, h) => withRates(sum(withHour.filter((r) => r.hour === h))));
  const byDay = WEEKDAYS.map((_, d) => withRates(sum(heat.filter((r) => r.weekday === d + 1))));
  const noHour = heat.filter((h) => h.hour == null).reduce((s, r) => s + r.sends, 0);
  const total = heat.reduce((s, r) => s + r.sends, 0);
  const cells = (f: "openRate" | "clickRate" | "sent") => withHour.map((r) => ({ x: r.hour as number, y: r.weekday - 1, value: f === "sent" ? r.sent : r[f] }));
  // "best" only among hours / days with a meaningful share (≥ 2 %) of the volume
  const timedSent = byHour.reduce((s, r) => s + r.sent, 0);
  const daySent = byDay.reduce((s, r) => s + r.sent, 0);
  const best = byHour.map((r, h) => ({ h, r })).filter((x) => x.r.sent > 0 && x.r.sent >= timedSent * 0.02)
    .sort((a, b) => (b.r.openRate ?? 0) - (a.r.openRate ?? 0))[0];
  const bestDay = byDay.map((r, d) => ({ d, r })).filter((x) => x.r.sent > 0 && x.r.sent >= daySent * 0.02)
    .sort((a, b) => (b.r.openRate ?? 0) - (a.r.openRate ?? 0))[0];

  return (
    <>
      <PageHeader title="Timing" description={
        <>When sends go out and how timing affects engagement
          {best && <> · best hour <b className="text-slate-700 dark:text-slate-200">{HOURS[best.h]}:00</b> ({fmtPct(best.r.openRate)} open)</>}
          {bestDay && <> · best day <b className="text-slate-700 dark:text-slate-200">{WEEKDAYS[bestDay.d]}</b> ({fmtPct(bestDay.r.openRate)} open)</>}
        </>} />
      <Filters ctx={ctx} />
      {total === 0 ? <EmptyState title="Nothing matches these filters" text="Try a longer date range or remove some filters." action={false} /> : (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Open rate by weekday and hour" subtitle="Darker = better open rate">
              <HeatmapChart height={320} cells={cells("openRate")} xLabels={HOURS} yLabels={WEEKDAYS} metricName="Open %" />
            </Card>
            <Card title="Emails sent by weekday and hour" subtitle="Where the volume goes">
              <HeatmapChart height={320} cells={cells("sent")} xLabels={HOURS} yLabels={WEEKDAYS} metricName="Sent" format="compact" />
            </Card>
          </div>
          <Card title="By hour of day" subtitle={noHour ? `Sent (bars) with open rate (line) · ${noHour.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} sends have no time and are left out` : "Sent (bars) with open rate (line)"}>
            <TimeSeriesChart categoryKind="text" dates={HOURS.map((h) => `${h}:00`)} height={300} series={[
              { name: "Sent", values: byHour.map((r) => r.sent), kind: "bar", color: "#c7d2fe" },
              { name: "Open %", values: byHour.map((r) => r.openRate), axis: 1, format: "pct", color: "#6366f1" },
            ]} />
          </Card>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="Click rate by hour of day">
              <BarChart sortByLabel height={260} format="pct" color="#10b981" items={byHour.map((r, h) => ({ label: `${HOURS[h]}:00`, value: r.clickRate }))} />
            </Card>
            <Card title="Click rate by weekday">
              <BarChart sortByLabel height={260} format="pct" color="#10b981" items={byDay.map((r, d) => ({ label: WEEKDAYS[d], value: r.clickRate }))} />
            </Card>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <Card title="By weekday" subtitle="Sent (bars) with open rate (line)">
              <TimeSeriesChart categoryKind="text" dates={WEEKDAYS} height={300} series={[
                { name: "Sent", values: byDay.map((r) => r.sent), kind: "bar", color: "#bae6fd" },
                { name: "Open %", values: byDay.map((r) => r.openRate), axis: 1, format: "pct", color: "#6366f1" },
              ]} />
            </Card>
            <Card title="Deliverability by weekday" subtitle="Bounce and unsub rate (left), abuse rate (right)">
              <TimeSeriesChart categoryKind="text" dates={WEEKDAYS} height={300} series={[
                { name: "Bounce %", values: byDay.map((r) => r.bounceRate), kind: "bar", format: "pct", color: "#f43f5e" },
                { name: "Unsub %", values: byDay.map((r) => r.unsubRate), kind: "bar", format: "pct", color: "#f59e0b" },
                { name: "Abuse %", values: byDay.map((r) => r.abuseRate), kind: "bar", axis: 1, format: "pct", color: "#8b5cf6" },
              ]} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
