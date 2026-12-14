import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "./ui";
import { fmtInt, fmtPct } from "@/lib/format";
import type { Alert } from "@/lib/queries";

const LABEL: Record<string, string> = { bounce: "Bounce", abuse: "Abuse", unsub: "Unsub" };

export function AlertList({ alerts, limits, max = 8 }: { alerts: Alert[]; limits: { bounce: number; abuse: number; unsub: number }; max?: number }) {
  if (!alerts.length) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center">
        <CheckCircle2 className="h-8 w-8 text-emerald-500" />
        <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">All within limits</p>
        <p className="mt-0.5 text-xs text-slate-500">Bounce ≤ {fmtPct(limits.bounce)}, abuse ≤ {fmtPct(limits.abuse)}, unsub ≤ {fmtPct(limits.unsub)}</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-slate-100 dark:divide-white/5">
      {alerts.slice(0, max).map((a) => (
        <li key={`${a.type}:${a.key}`} className="flex items-start gap-3 py-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          <div className="min-w-0 flex-1">
            <Link href={`/${a.type === "Domain" ? "domains" : "campaigns"}/${encodeURIComponent(a.key)}`}
              className="block truncate text-sm font-medium text-slate-800 hover:text-brand-600 dark:text-slate-100" title={a.key}>{a.key}</Link>
            <p className="text-[11px] text-slate-500">{a.type} · {fmtInt(a.sent)} sent</p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1">
            {a.issues.map((i) => (
              <Badge key={i} tone="red">{LABEL[i]} {fmtPct(i === "bounce" ? a.bounceRate : i === "abuse" ? a.abuseRate : a.unsubRate)}</Badge>
            ))}
          </div>
        </li>
      ))}
      {alerts.length > max && <li className="pt-2 text-xs text-slate-500">+ {alerts.length - max} more</li>}
    </ul>
  );
}
