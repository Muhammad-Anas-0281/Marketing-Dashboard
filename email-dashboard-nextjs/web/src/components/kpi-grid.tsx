import { KpiCard } from "./kpi";
import { PALETTE } from "@/lib/palette";
import { METRICS, change, type MetricKey, type WithRates } from "@/lib/metrics";

/** A row of KPI cards: value, change vs the previous period and a daily sparkline. */
export function KpiGrid({ keys, cur, prev, daily, className = "grid-cols-2 md:grid-cols-3 xl:grid-cols-6" }: {
  keys: MetricKey[]; cur: WithRates; prev: WithRates | null; daily: WithRates[]; className?: string;
}) {
  return (
    <div className={`grid gap-3 ${className}`}>
      {keys.map((k, i) => {
        const m = METRICS[k];
        return (
          <KpiCard key={k} label={m.label} value={cur[k] as number | null} kind={m.kind} better={m.better} help={m.help}
            delta={prev ? change(cur[k] as number | null, prev[k] as number | null) : undefined}
            spark={daily.map((d) => d[k] as number | null)}
            color={m.better === "down" ? "#f43f5e" : PALETTE[i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : 2]} />
        );
      })}
    </div>
  );
}
