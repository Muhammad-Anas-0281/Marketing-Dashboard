"use client";

import { useEffect, useState } from "react";
import { LogOut, Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
    setDark(next);
    window.dispatchEvent(new Event("themechange"));
  }
  return (
    <button onClick={toggle} aria-label="Toggle dark mode" title="Toggle dark mode"
      className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white">
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export function LogoutButton({ user }: { user: string }) {
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }
  return (
    <div className="flex items-center gap-2 border-l border-slate-200 pl-3 dark:border-white/10">
      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold uppercase text-brand-700 dark:bg-brand-500/20 dark:text-brand-400">
        {user.slice(0, 2)}
      </div>
      <button onClick={logout} title="Sign out" aria-label="Sign out"
        className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-white/10">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}
