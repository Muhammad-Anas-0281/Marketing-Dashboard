"use client";

import { useState } from "react";
import clsx from "clsx";

export type Tab = { key: string; label: string; count?: number; content: React.ReactNode };

export function Tabs({ tabs, className }: { tabs: Tab[]; className?: string }) {
  const [active, setActive] = useState(tabs[0]?.key);
  const current = tabs.find((t) => t.key === active) ?? tabs[0];
  return (
    <div className={className}>
      <div role="tablist" className="mb-4 flex gap-1 border-b border-slate-200 dark:border-white/10">
        {tabs.map((t) => (
          <button key={t.key} role="tab" aria-selected={t.key === current.key} onClick={() => setActive(t.key)}
            className={clsx("-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition",
              t.key === current.key
                ? "border-brand-600 text-brand-700 dark:border-brand-400 dark:text-brand-300"
                : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")}>
            {t.label}
            {t.count !== undefined && (
              <span className={clsx("rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                t.key === current.key ? "bg-brand-100 text-brand-700 dark:bg-brand-500/20 dark:text-brand-300" : "bg-slate-100 text-slate-500 dark:bg-white/10")}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel">{current.content}</div>
    </div>
  );
}
