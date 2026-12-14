"use client";

import clsx from "clsx";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Sparkline } from "./charts";
import { fmtCompact, fmtDelta, fmtInt, fmtPct } from "@/lib/format";

export type KpiProps = {
  label: string; value: number | null; kind: "count" | "rate"; delta?: number | null; better?: "up" | "down";
  spark?: (number | null)[]; color?: string; help?: string; sub?: string;
};

export function KpiCard({ label, value, kind, delta, better = "up", spark, color, help, sub }: KpiProps) {
  const good = delta == null || delta === 0 ? null : (delta > 0) === (better === "up");
  const Icon = delta == null || Math.abs(delta) < 0.0005 ? Minus : delta > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="animate-in group relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm shadow-slate-200/50 transition hover:shadow-md dark:border-white/5 dark:bg-slate-900 dark:shadow-none" title={help}>
      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</p>
      <div className="mt-1.5 flex items-baseline gap-2">
        <p className="num text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {kind === "rate" ? fmtPct(value) : value != null && value >= 100_000 ? fmtCompact(value) : fmtInt(value)}
        </p>
        {delta !== undefined && delta !== null && (
          <span className={clsx("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[11px] font-medium num",
            good === null ? "bg-slate-100 text-slate-500 dark:bg-white/5" : good
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
              : "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400")}>
            <Icon className="h-3 w-3" />{fmtDelta(delta)}
          </span>
        )}
      </div>
      {sub && <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>}
      {spark && spark.length > 1 && <div className="-mx-1 mt-2"><Sparkline values={spark} color={color} /></div>}
    </div>
  );
}
