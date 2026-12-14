"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";

export default function DashError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto mt-16 max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm dark:border-rose-500/20 dark:bg-slate-900">
      <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
      <h2 className="mt-3 text-lg font-semibold text-slate-900 dark:text-white">This page could not be loaded</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Usually the database is still starting or not reachable. Check <code className="rounded bg-slate-100 px-1 dark:bg-white/10">docker compose ps</code> and try again.
      </p>
      {error.digest && <p className="mt-2 text-xs text-slate-400">Reference: {error.digest}</p>}
      <button onClick={reset} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500">
        <RotateCcw className="h-4 w-4" /> Try again
      </button>
    </div>
  );
}
