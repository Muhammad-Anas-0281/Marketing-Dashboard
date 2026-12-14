"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as echarts from "echarts/core";
import {
  BarChart as EBar, FunnelChart as EFunnel, GaugeChart as EGauge, HeatmapChart as EHeat, LineChart as ELine,
  PieChart as EPie, RadarChart as ERadar, ScatterChart as EScatter, TreemapChart as ETreemap,
} from "echarts/charts";
import {
  DataZoomComponent, GridComponent, LegendComponent, MarkLineComponent, RadarComponent, TitleComponent, TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { fmtCompact, fmtDate, fmtInt, fmtPct } from "@/lib/format";
import { PALETTE } from "@/lib/palette";

echarts.use([EBar, ELine, EPie, EFunnel, EHeat, ETreemap, EScatter, ERadar, EGauge, GridComponent, TooltipComponent,
  LegendComponent, VisualMapComponent, DataZoomComponent, MarkLineComponent, RadarComponent, TitleComponent, CanvasRenderer]);

export { PALETTE };

type Theme = { dark: boolean; font: string; text: string; muted: string; line: string; tooltipBg: string; tooltipBorder: string };
export type Fmt = "int" | "pct" | "compact";

const fmt = (f: Fmt | undefined, v: unknown): string => {
  const n = typeof v === "number" ? v : v == null ? null : Number(v);
  if (f === "pct") return fmtPct(n);
  if (f === "compact") return fmtCompact(n);
  return fmtInt(n);
};
/** Axis ticks: as few decimals as the tick needs (1.5% stays 1.5%, not a second "2%"). */
const pctDigits = (v: number) => {
  const p = Math.abs(v * 100);
  if (Math.abs(p - Math.round(p)) < 1e-6) return 0;
  if (Math.abs(p * 10 - Math.round(p * 10)) < 1e-6) return 1;
  return 2;
};
const axisFmt = (f: Fmt | undefined) => (v: number) => (f === "pct" ? fmtPct(v, pctDigits(v)) : fmtCompact(v));

const FALLBACK_FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Canvas text cannot use CSS variables (an invalid font string silently falls back to 10px), so resolve the real family. */
function pageFont(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-inter").trim();
  return v ? `${v}, ${FALLBACK_FONT}` : FALLBACK_FONT;
}

function useTheme(): Theme {
  const [dark, setDark] = useState(false);
  const [font, setFont] = useState(FALLBACK_FONT);
  useEffect(() => {
    const read = () => setDark(document.documentElement.classList.contains("dark"));
    read();
    setFont(pageFont());
    window.addEventListener("themechange", read);
    return () => window.removeEventListener("themechange", read);
  }, []);
  return dark
    ? { dark, font, text: "#cbd5e1", muted: "#64748b", line: "rgba(148,163,184,0.14)", tooltipBg: "#0f172a", tooltipBorder: "#1e293b" }
    : { dark, font, text: "#475569", muted: "#94a3b8", line: "#eef2f6", tooltipBg: "#ffffff", tooltipBorder: "#e2e8f0" };
}

function base(t: Theme) {
  return {
    color: PALETTE,
    textStyle: { fontFamily: t.font, color: t.text },
    tooltip: {
      backgroundColor: t.tooltipBg, borderColor: t.tooltipBorder, borderWidth: 1, padding: [8, 12],
      textStyle: { color: t.dark ? "#e2e8f0" : "#1e293b", fontSize: 12 },
      extraCssText: "border-radius:10px;box-shadow:0 10px 30px -10px rgba(15,23,42,.25);",
    },
    legend: { top: 0, type: "scroll", icon: "roundRect", itemWidth: 10, itemHeight: 10, textStyle: { color: t.text, fontSize: 11 } },
    animationDuration: 500,
  };
}

/** Base chart: owns the ECharts instance, resizes with its box and re-renders on theme change. */
export function EChart({ build, height = 300, onClick, ariaLabel }: {
  build: (t: Theme) => Record<string, unknown>; height?: number; ariaLabel?: string;
  onClick?: (p: { name: string; data: unknown; seriesName?: string }) => void;
}) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const theme = useTheme();
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    c.on("click", (p) => clickRef.current?.(p as never));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, []);

  useEffect(() => {
    chart.current?.setOption(build(theme), { notMerge: true });
  });

  return <div ref={el} role="img" aria-label={ariaLabel} style={{ height, width: "100%", cursor: onClick ? "pointer" : undefined }} />;
}

/** Click a bar/slice/point to open the detail page of that item (keeps the dashboard filters). */
function useOpen(hrefBase?: string) {
  const router = useRouter();
  const sp = useSearchParams();
  if (!hrefBase) return undefined;
  return (name: string) => {
    const qs = sp.toString();
    router.push(`${hrefBase}${encodeURIComponent(name)}${qs ? `?${qs}` : ""}`);
  };
}

// ------------------------------------------------------------------ time series
export type Series = {
  name: string; values: (number | null)[]; kind?: "bar" | "line" | "area"; axis?: 0 | 1; format?: Fmt; color?: string; stack?: string;
  /** draw a dashed limit line at this value */
  threshold?: number;
};

/** Combo chart over dates (or any categories with categoryKind="text"): bars, lines, areas, two axes. */
export function TimeSeriesChart({ dates, series, height = 300, categoryKind = "date" }: {
  dates: string[]; series: Series[]; height?: number; categoryKind?: "date" | "text";
}) {
  const label = (v: string, year = true) => (categoryKind === "date" ? fmtDate(v, year) : v);
  const dual = series.some((s) => s.axis === 1);
  const leftFmt = series.find((s) => (s.axis ?? 0) === 0)?.format;
  // keep a limit line in view even when every value is far below it
  const limit = Math.max(0, ...series.filter((s) => (s.axis ?? 0) === 0 && s.threshold != null).map((s) => s.threshold as number));
  const rightFmt = series.find((s) => s.axis === 1)?.format;
  const zoom = dates.length > 45;
  return (
    <EChart height={height} ariaLabel={series.map((s) => s.name).join(", ")} build={(t) => ({
      ...base(t),
      grid: { left: 8, right: dual ? 8 : 16, top: 36, bottom: zoom ? 48 : 8, containLabel: true },
      tooltip: {
        ...base(t).tooltip, trigger: "axis", axisPointer: { type: "line", lineStyle: { color: t.muted } },
        formatter: (ps: { axisValue: string; marker: string; seriesName: string; value: number; seriesIndex: number }[]) =>
          `<div style="font-weight:600;margin-bottom:4px">${label(ps[0]?.axisValue)}</div>` +
          ps.map((p) => `<div style="display:flex;justify-content:space-between;gap:16px">${p.marker}${p.seriesName}<b style="margin-left:auto">${fmt(series[p.seriesIndex]?.format, p.value)}</b></div>`).join(""),
      },
      xAxis: {
        type: "category", data: dates, boundaryGap: series.some((s) => s.kind === "bar"),
        axisLine: { lineStyle: { color: t.line } }, axisTick: { show: false },
        axisLabel: { color: t.muted, fontSize: 11, formatter: (v: string) => label(v, false) },
      },
      yAxis: [
        { type: "value", max: limit ? (v: { max: number }) => Math.max(v.max, limit * 1.15) : undefined,
          splitLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, fontSize: 11, formatter: axisFmt(leftFmt) } },
        ...(dual ? [{ type: "value", splitLine: { show: false }, axisLabel: { color: t.muted, fontSize: 11, formatter: axisFmt(rightFmt) } }] : []),
      ],
      dataZoom: zoom ? [{ type: "inside" }, { type: "slider", height: 18, bottom: 8, borderColor: "transparent", fillerColor: "rgba(99,102,241,0.12)", textStyle: { color: t.muted } }] : [],
      series: series.map((s, i) => ({
        name: s.name, data: s.values, type: s.kind === "bar" ? "bar" : "line", yAxisIndex: s.axis ?? 0, stack: s.stack,
        smooth: 0.25, showSymbol: dates.length < 20, symbolSize: 6, barMaxWidth: 28,
        itemStyle: { color: s.color ?? PALETTE[i % PALETTE.length], borderRadius: s.kind === "bar" ? [4, 4, 0, 0] : 0 },
        lineStyle: { width: 2.2 },
        areaStyle: s.kind === "area" ? {
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${s.color ?? PALETTE[i % PALETTE.length]}55` },
            { offset: 1, color: `${s.color ?? PALETTE[i % PALETTE.length]}05` }]),
        } : undefined,
        emphasis: { focus: "series" },
        markLine: s.threshold != null ? {
          silent: true, symbol: "none", lineStyle: { type: "dashed", color: "#f43f5e", width: 1.2 },
          label: { formatter: `limit ${fmt(s.format, s.threshold)}`, color: "#f43f5e", fontSize: 10, position: "insideEndTop" },
          data: [{ yAxis: s.threshold }],
        } : undefined,
      })),
    })} />
  );
}

// ------------------------------------------------------------------ bars
export type Item = { label: string; value: number | null };

export function BarChart({ items, format = "int", horizontal = false, color, height = 300, hrefBase, sortByLabel = false }: {
  items: Item[]; format?: Fmt; horizontal?: boolean; color?: string; height?: number; hrefBase?: string; sortByLabel?: boolean;
}) {
  const open = useOpen(hrefBase);
  const data = sortByLabel ? items : [...items].sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const shown = horizontal ? [...data].reverse() : data;
  const cat = { type: "category", data: shown.map((d) => d.label), axisTick: { show: false } };
  return (
    <EChart height={height} onClick={open ? (p) => open(p.name) : undefined} build={(t) => {
      const catAxis = { ...cat, axisLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, fontSize: 11, width: horizontal ? 130 : 80, overflow: "truncate" } };
      // horizontal bars carry their value as a label, so the value axis needs no tick labels
      const valAxis = { type: "value", splitLine: { lineStyle: { color: t.line } }, axisLabel: { show: !horizontal, color: t.muted, fontSize: 11, formatter: axisFmt(format) } };
      return {
        ...base(t),
        grid: { left: 8, right: horizontal ? 48 : 12, top: 12, bottom: 8, containLabel: true },
        tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => fmt(format, v) },
        xAxis: horizontal ? valAxis : catAxis,
        yAxis: horizontal ? catAxis : valAxis,
        series: [{
          type: "bar", data: shown.map((d) => d.value), barMaxWidth: horizontal ? 18 : 34,
          itemStyle: {
            borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0],
            color: new echarts.graphic.LinearGradient(horizontal ? 1 : 0, horizontal ? 0 : 0, 0, horizontal ? 0 : 1, [
              { offset: 0, color: color ?? PALETTE[0] }, { offset: 1, color: `${color ?? PALETTE[0]}aa` }]),
          },
          label: { show: shown.length <= (horizontal ? 25 : 12), position: horizontal ? "right" : "top", color: t.muted, fontSize: 10, formatter: (p: { value: number }) => fmt(format === "int" ? "compact" : format, p.value) },
        }],
      };
    }} />
  );
}

export function StackedBarChart({ categories, series, format = "int", horizontal = false, height = 320, percent = false }: {
  categories: string[]; series: { name: string; values: number[] }[]; format?: Fmt; horizontal?: boolean; height?: number; percent?: boolean;
}) {
  const totals = categories.map((_, i) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0));
  const vals = (s: { values: number[] }) => (percent ? s.values.map((v, i) => (totals[i] ? v / totals[i] : 0)) : s.values);
  const f: Fmt = percent ? "pct" : format;
  return (
    <EChart height={height} build={(t) => {
      const catAxis = { type: "category", data: categories, axisTick: { show: false }, axisLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, fontSize: 11, width: 110, overflow: "truncate" } };
      const valAxis = { type: "value", max: percent ? 1 : undefined, splitLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, fontSize: 11, formatter: axisFmt(f) } };
      return {
        ...base(t),
        grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
        tooltip: { ...base(t).tooltip, trigger: "axis", axisPointer: { type: "shadow" }, valueFormatter: (v: number) => fmt(f, v) },
        xAxis: horizontal ? valAxis : catAxis, yAxis: horizontal ? catAxis : valAxis,
        series: series.map((s) => ({ name: s.name, type: "bar", stack: "total", data: vals(s), barMaxWidth: 36, emphasis: { focus: "series" } })),
      };
    }} />
  );
}

// ------------------------------------------------------------------ parts of a whole
/** Donut with the total in the middle and a legend of shares beside it (below it in narrow cards). */
export function DonutChart({ items, format = "int", height = 300, hrefBase, maxSlices = 6 }: {
  items: Item[]; format?: Fmt; height?: number; hrefBase?: string; maxSlices?: number;
}) {
  const open = useOpen(hrefBase);
  const sorted = [...items].filter((d) => (d.value ?? 0) > 0).sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
  const top = sorted.slice(0, maxSlices);
  const restItems = sorted.slice(maxSlices);
  const rest = restItems.reduce((s, d) => s + (d.value ?? 0), 0);
  const slices = [
    ...top.map((d, i) => ({ name: d.label, value: d.value ?? 0, color: PALETTE[i % PALETTE.length], link: true })),
    ...(rest > 0 ? [{ name: `${restItems.length} other${restItems.length === 1 ? "" : "s"}`, value: rest, color: "#94a3b8", link: false }] : []),
  ];
  const total = slices.reduce((s, d) => s + d.value, 0);
  const ring = Math.min(220, Math.max(170, Math.round(height * 0.68)));
  const short = (v: number) => fmt(format === "int" ? "compact" : format, v);

  return (
    <div className="@container">
      <div className="flex flex-col items-center gap-5 @sm:flex-row">
        <div className="relative w-full max-w-[230px] shrink-0 @sm:w-[44%]">
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="num text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{short(total)}</span>
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">total</span>
          </div>
          <EChart height={ring} ariaLabel={`Share of total: ${slices.map((d) => d.name).join(", ")}`}
            onClick={open ? (p) => { const d = slices.find((x) => x.name === p.name); if (d?.link) open(d.name); } : undefined}
            build={(t) => ({
              ...base(t),
              legend: { show: false },
              tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: { marker: string; name: string; value: number; percent: number }) =>
                `${p.marker}${p.name}<br/><b>${fmt(format, p.value)}</b> · ${p.percent.toFixed(1)}%` },
              series: [{
                type: "pie", radius: ["64%", "90%"], center: ["50%", "50%"], padAngle: 1.5, startAngle: 90,
                itemStyle: { borderRadius: 5, borderColor: t.dark ? "#0f172a" : "#fff", borderWidth: 2 },
                label: { show: false }, labelLine: { show: false }, emphasis: { scale: true, scaleSize: 5 },
                data: slices.map((d) => ({ name: d.name, value: d.value, itemStyle: { color: d.color } })),
              }],
            })} />
        </div>
        <ul className="w-full min-w-0 flex-1 space-y-2.5">
          {slices.map((d) => {
            const share = total ? d.value / total : 0;
            return (
              <li key={d.name}>
                <div className="flex items-center gap-2 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: d.color }} />
                  {open && d.link ? (
                    <button onClick={() => open(d.name)} title={d.name}
                      className="min-w-0 truncate text-left text-slate-700 hover:text-brand-600 dark:text-slate-200 dark:hover:text-brand-400">{d.name}</button>
                  ) : (
                    <span title={d.name} className="min-w-0 truncate text-slate-700 dark:text-slate-200">{d.name}</span>
                  )}
                  <span className="num ml-auto shrink-0 text-xs text-slate-400">{short(d.value)}</span>
                  <span className="num w-12 shrink-0 text-right text-xs font-semibold text-slate-700 dark:text-slate-200">{(share * 100).toFixed(1)}%</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/5">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(share * 100, 0.5)}%`, background: d.color }} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function FunnelChart({ stages, height = 300 }: { stages: Item[]; height?: number }) {
  const first = stages[0]?.value || 0;
  return (
    <EChart height={height} build={(t) => ({
      ...base(t),
      tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: { name: string; value: number }) => `${p.name}<br/><b>${fmtInt(p.value)}</b> · ${first ? fmtPct(p.value / first) : "–"} of sent` },
      legend: { show: false },
      series: [{
        // labels sit beside the shape: the click step is often far too narrow to hold text
        type: "funnel", left: 4, width: "52%", top: 8, bottom: 8, sort: "none", gap: 3, minSize: "4%",
        label: { show: true, position: "right", color: t.text, fontSize: 12, lineHeight: 16,
          formatter: (p: { name: string; value: number }) => `{b|${p.name}}\n${fmtCompact(p.value)} · ${first ? fmtPct(p.value / first) : "–"}`,
          rich: { b: { fontWeight: 600, color: t.dark ? "#f1f5f9" : "#0f172a", fontSize: 12 } } },
        labelLine: { show: true, length: 12, lineStyle: { color: t.muted } },
        itemStyle: { borderWidth: 0, borderRadius: 4 },
        data: stages.map((s, i) => ({ name: s.label, value: s.value, itemStyle: { color: PALETTE[i] } })),
      }],
    })} />
  );
}

export function TreemapChart({ data, height = 360, format = "int" }: {
  data: { name: string; value: number; children?: { name: string; value: number }[] }[]; height?: number; format?: Fmt;
}) {
  return (
    <EChart height={height} build={(t) => ({
      ...base(t),
      tooltip: { ...base(t).tooltip, formatter: (p: { treePathInfo: { name: string }[]; value: number }) =>
        `${p.treePathInfo.slice(1).map((x) => x.name).join(" › ")}<br/><b>${fmt(format, p.value)}</b>` },
      series: [{
        type: "treemap", data, roam: false, nodeClick: "zoomToNode", width: "100%", height: "88%", top: 0,
        breadcrumb: { show: true, bottom: 0, itemStyle: { color: t.dark ? "#1e293b" : "#f1f5f9", textStyle: { color: t.text } } },
        label: { show: true, formatter: "{b}", fontSize: 12 },
        upperLabel: { show: true, height: 22, color: "#fff", fontWeight: 600 },
        levels: [
          { itemStyle: { borderColor: t.dark ? "#0f172a" : "#fff", borderWidth: 3, gapWidth: 3 } },
          { colorSaturation: [0.35, 0.6], itemStyle: { borderColorSaturation: 0.7, gapWidth: 1, borderWidth: 1 } },
        ],
      }],
    })} />
  );
}

// ------------------------------------------------------------------ relationships
export function BubbleChart({ points, xLabel, yLabel, sizeLabel, xFormat = "int", yFormat = "pct", height = 360, hrefBase }: {
  points: { name: string; x: number; y: number | null; size: number }[]; xLabel: string; yLabel: string; sizeLabel: string;
  xFormat?: Fmt; yFormat?: Fmt; height?: number; hrefBase?: string;
}) {
  const open = useOpen(hrefBase);
  const maxSize = Math.max(1, ...points.map((p) => p.size));
  return (
    <EChart height={height} onClick={open ? (p) => open((p.data as { name: string }).name) : undefined} build={(t) => ({
      ...base(t),
      grid: { left: 12, right: 24, top: 24, bottom: 28, containLabel: true },
      tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: { data: { name: string; value: [number, number, number] } }) =>
        `<b>${p.data.name}</b><br/>${xLabel}: ${fmt(xFormat, p.data.value[0])}<br/>${yLabel}: ${fmt(yFormat, p.data.value[1])}<br/>${sizeLabel}: ${fmtInt(p.data.value[2])}` },
      xAxis: { type: "value", name: xLabel, nameLocation: "middle", nameGap: 26, nameTextStyle: { color: t.muted }, splitLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, formatter: axisFmt(xFormat) } },
      yAxis: { type: "value", name: yLabel, nameTextStyle: { color: t.muted }, splitLine: { lineStyle: { color: t.line } }, axisLabel: { color: t.muted, formatter: axisFmt(yFormat) } },
      series: [{
        type: "scatter",
        data: points.filter((p) => p.y != null).map((p, i) => ({ name: p.name, value: [p.x, p.y, p.size], itemStyle: { color: `${PALETTE[i % PALETTE.length]}cc`, borderColor: PALETTE[i % PALETTE.length] } })),
        symbolSize: (v: [number, number, number]) => 10 + 40 * Math.sqrt(v[2] / maxSize),
        emphasis: { focus: "self", label: { show: true, formatter: (p: { name: string }) => p.name, position: "top", color: t.text } },
      }],
    })} />
  );
}

export function HeatmapChart({ cells, xLabels, yLabels, format = "pct", height = 320, metricName }: {
  cells: { x: number; y: number; value: number | null }[]; xLabels: string[]; yLabels: string[]; format?: Fmt; height?: number; metricName: string;
}) {
  const vals = cells.map((c) => c.value).filter((v): v is number => v != null);
  const min = vals.length ? Math.min(...vals) : 0;
  const max = vals.length ? Math.max(...vals) : 1;
  return (
    <EChart height={height} build={(t) => ({
      ...base(t),
      grid: { left: 8, right: 8, top: 8, bottom: 56, containLabel: true },
      tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: { value: [number, number, number] }) =>
        `${yLabels[p.value[1]]} ${xLabels[p.value[0]]}:00<br/>${metricName}: <b>${fmt(format, p.value[2])}</b>` },
      xAxis: { type: "category", data: xLabels, splitArea: { show: false }, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: t.muted, fontSize: 10, interval: xLabels.length > 12 ? 2 : 0 } },
      yAxis: { type: "category", data: yLabels, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: t.muted, fontSize: 11 } },
      visualMap: { min, max: max === min ? min + 1e-9 : max, calculable: true, orient: "horizontal", left: "center", bottom: 0, itemHeight: 160, itemWidth: 10,
        text: [fmt(format, max), fmt(format, min)], textStyle: { color: t.muted, fontSize: 10 },
        inRange: { color: t.dark ? ["#1e1b4b", "#4338ca", "#818cf8", "#fde68a"] : ["#eef2ff", "#a5b4fc", "#6366f1", "#312e81"] } },
      series: [{ type: "heatmap", data: cells.filter((c) => c.value != null).map((c) => [c.x, c.y, c.value]),
        itemStyle: { borderRadius: 3, borderColor: t.dark ? "#0f172a" : "#fff", borderWidth: 2 },
        emphasis: { itemStyle: { shadowBlur: 8, shadowColor: "rgba(0,0,0,0.3)" } } }],
    })} />
  );
}

export function RadarChart({ indicators, series, height = 320 }: {
  indicators: { name: string; max: number }[]; series: { name: string; values: number[] }[]; height?: number;
}) {
  return (
    <EChart height={height} build={(t) => ({
      ...base(t),
      tooltip: { ...base(t).tooltip, trigger: "item", formatter: (p: { name: string; value: number[] }) =>
        `<b>${p.name}</b><br/>` + indicators.map((ind, i) => `${ind.name}: ${fmtPct(p.value[i])}`).join("<br/>") },
      radar: { indicator: indicators, radius: "62%", center: ["50%", "56%"], splitNumber: 4,
        axisName: { color: t.muted, fontSize: 11 }, splitLine: { lineStyle: { color: t.line } },
        splitArea: { areaStyle: { color: ["transparent"] } }, axisLine: { lineStyle: { color: t.line } } },
      series: [{ type: "radar", symbolSize: 4, areaStyle: { opacity: 0.12 }, lineStyle: { width: 2 },
        data: series.map((s) => ({ name: s.name, value: s.values })) }],
    })} />
  );
}

/** Progress arc with the value in the middle. Colour follows good / warning / bad bands of the value. */
export function GaugeChart({ value, label, max = 1, height = 200, bands }: {
  value: number | null; label: string; max?: number; height?: number;
  /** [warnAt, goodAt] for higher-is-better values; omit for brand colour */
  bands?: [number, number];
}) {
  const v = value ?? 0;
  const color = !bands ? PALETTE[0] : v >= bands[1] ? "#10b981" : v >= bands[0] ? "#f59e0b" : "#f43f5e";
  return (
    <EChart height={height} build={(t) => ({
      ...base(t),
      series: [{
        type: "gauge", min: 0, max, startAngle: 215, endAngle: -35, radius: "95%", center: ["50%", "58%"],
        progress: { show: true, width: 14, roundCap: true, itemStyle: { color } },
        axisLine: { roundCap: true, lineStyle: { width: 14, color: [[1, t.dark ? "rgba(148,163,184,0.15)" : "#eef2f6"]] } },
        pointer: { show: false }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { show: false }, anchor: { show: false },
        title: { offsetCenter: [0, "32%"], color: t.muted, fontSize: 11 },
        detail: { offsetCenter: [0, "-2%"], fontSize: 28, fontWeight: 700, color: t.dark ? "#f1f5f9" : "#0f172a", formatter: () => fmtPct(value) },
        data: [{ value: Math.min(v, max), name: label }],
      }],
    })} />
  );
}

export function Sparkline({ values, color = PALETTE[0], height = 36 }: { values: (number | null)[]; color?: string; height?: number }) {
  return (
    <EChart height={height} build={() => ({
      grid: { left: 0, right: 0, top: 4, bottom: 2 },
      xAxis: { type: "category", show: false, boundaryGap: false, data: values.map((_, i) => i) },
      yAxis: { type: "value", show: false, scale: true },
      tooltip: { show: false },
      series: [{ type: "line", data: values, smooth: 0.3, showSymbol: false, lineStyle: { width: 1.8, color },
        areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: `${color}40` }, { offset: 1, color: `${color}00` }]) } }],
      animation: false,
    })} />
  );
}
