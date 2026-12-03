"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  badge?: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home" },
  { href: "/onboarding", label: "Business & Staff", shortLabel: "Business" },
];

interface AppShellProps {
  children: ReactNode;
  businessName?: string;
  activeRole?: string;
  planCode?: string;
}

export function AppShell({
  children,
  businessName = "No Active Business Yet",
  activeRole = "GUEST",
  planCode = "FREE",
}: AppShellProps) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-[#060b14] text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#060b14]/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link href="/dashboard" className="flex items-center gap-2 shrink-0">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-400">
                PG
              </span>
              <span className="font-bold tracking-tight text-sm sm:text-base text-white">
                PAYGUARD NG
              </span>
            </Link>
            <span className="hidden sm:inline-block text-slate-700">/</span>
            <span className="truncate text-xs text-slate-400 max-w-[160px] md:max-w-[260px]">
              {businessName}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
              {planCode}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium uppercase text-slate-300">
              {activeRole}
            </span>
          </div>
        </div>
      </header>

      {/* Main Layout with Desktop Sidebar */}
      <div className="mx-auto flex w-full max-w-6xl flex-1">
        <aside className="hidden md:flex md:w-56 md:shrink-0 md:flex-col md:border-r md:border-slate-800/80 md:p-4 md:gap-1.5">
          <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "text-slate-400 hover:bg-slate-900 hover:text-slate-100"
                }`}
              >
                <span>{item.label}</span>
                {item.badge && (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}

          <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-400 space-y-1.5">
            <p className="font-semibold text-slate-200">System Boundaries</p>
            <p>
              <span className="text-emerald-400 font-medium">System A:</span> Flutterwave plan billing.
            </p>
            <p>
              <span className="text-sky-400 font-medium">System B:</span> Customer transfer verification.
            </p>
          </div>
        </aside>

        <main className="flex-1 min-w-0 px-4 py-5 pb-24 md:pb-8">{children}</main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#060b14]/95 backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-2 h-16">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 text-xs font-medium ${
                  active ? "text-emerald-400" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <span>{item.shortLabel}</span>
                <span
                  className={`h-1 w-6 rounded-full ${
                    active ? "bg-emerald-400" : "bg-transparent"
                  }`}
                />
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
