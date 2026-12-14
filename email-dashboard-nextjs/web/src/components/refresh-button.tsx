"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import clsx from "clsx";
import { RefreshCw } from "lucide-react";

function ago(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return `${h} h ago`;
}

/** Reloads the page's numbers from the database without losing filters or scroll position. */
export function RefreshButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const [now, setNow] = useState(loadedAt);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);

  function refresh() {
    startTransition(() => {
      router.refresh();
      const t = Date.now();
      setLoadedAt(t);
      setNow(t);
    });
  }

  return (
    <button onClick={refresh} disabled={pending} title="Load the latest numbers"
      className={clsx("inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-600 shadow-sm transition hover:border-brand-300 hover:text-brand-700 disabled:cursor-wait dark:border-white/10 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-white", className)}>
      <RefreshCw className={clsx("h-3.5 w-3.5", pending && "animate-spin text-brand-500")} />
      {pending ? "Refreshing…" : "Refresh"}
      {!pending && <span className="hidden text-xs font-normal text-slate-400 md:inline">· {ago(now - loadedAt)}</span>}
    </button>
  );
}
