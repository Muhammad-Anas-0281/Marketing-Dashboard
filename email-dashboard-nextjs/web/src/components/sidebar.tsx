"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  CalendarClock, Globe, LayoutDashboard, ListTree, Menu, Megaphone, Rows3, Upload, Users, X,
} from "lucide-react";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/campaigns", label: "Campaigns", icon: Megaphone },
  { href: "/domains", label: "Domains", icon: Globe },
  { href: "/clients", label: "Clients", icon: Users },
  { href: "/segments", label: "Segments & subjects", icon: ListTree },
  { href: "/timing", label: "Timing", icon: CalendarClock },
  { href: "/sends", label: "All sends", icon: Rows3 },
];

// light mode: white panel with a soft brand highlight; dark mode: the original dark panel
const ACTIVE = "bg-brand-50 font-medium text-brand-700 dark:bg-white/10 dark:text-white";
const IDLE = "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200";
const ICON_ACTIVE = "text-brand-600 dark:text-brand-400";
const ICON_IDLE = "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300";

export function Sidebar() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  // keep the dashboard filters when moving between dashboard pages
  const qs = sp.toString();
  const withFilters = (href: string) => (qs ? `${href}?${qs}` : href);
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 shadow-lg shadow-brand-600/30 dark:shadow-brand-900/50">
          <svg viewBox="0 0 32 32" className="h-5 w-5"><path d="M7 11.5 16 17l9-5.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><rect x="7" y="9" width="18" height="14" rx="2.5" fill="none" stroke="#fff" strokeWidth="2.6" /></svg>
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-white">Email Analytics</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Campaign performance</p>
        </div>
      </div>
      <p className="px-5 pb-2 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Dashboards</p>
      <ul className="space-y-0.5 px-3">
        {NAV.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link href={withFilters(href)} onClick={() => setOpen(false)}
              className={clsx("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                isActive(href) ? ACTIVE : IDLE)}>
              <Icon className={clsx("h-4 w-4", isActive(href) ? ICON_ACTIVE : ICON_IDLE)} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="px-5 pb-2 pt-6 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Data</p>
      <ul className="px-3">
        <li>
          <Link href="/uploads" onClick={() => setOpen(false)}
            className={clsx("group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
              isActive("/uploads") ? ACTIVE : IDLE)}>
            <Upload className={clsx("h-4 w-4", isActive("/uploads") ? ICON_ACTIVE : ICON_IDLE)} />
            Upload &amp; history
          </Link>
        </li>
      </ul>
      <div className="mt-auto p-4">
        <div className="rounded-xl bg-gradient-to-br from-brand-50 to-sky-50 p-4 ring-1 ring-brand-100 dark:from-brand-600/30 dark:to-sky-500/10 dark:ring-white/10">
          <p className="text-xs font-medium text-slate-900 dark:text-white">Daily update</p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">Download the sheet as .xlsx or .csv and upload it. Re-uploads replace numbers, never double them.</p>
          <Link href="/uploads" onClick={() => setOpen(false)} className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-brand-600 px-2.5 py-1.5 text-[11px] font-medium text-white shadow-sm hover:bg-brand-500 dark:bg-white/10 dark:shadow-none dark:hover:bg-white/20">
            <Upload className="h-3 w-3" /> Upload sheet
          </Link>
        </div>
      </div>
    </nav>
  );

  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Open menu"
        className="fixed left-3 top-3 z-40 rounded-lg border border-slate-200 bg-white p-2 text-slate-700 shadow-sm lg:hidden dark:border-white/10 dark:bg-slate-900 dark:text-white">
        <Menu className="h-5 w-5" />
      </button>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block dark:border-white/5 dark:bg-slate-900/80">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40 dark:bg-slate-950/60" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-2xl dark:bg-slate-900">
            <button onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-3 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X className="h-5 w-5" /></button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}
