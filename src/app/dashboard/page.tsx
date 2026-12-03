import Link from "next/link";
import { AppShell } from "@/components/shell/AppShell";
import { KpiCard } from "@/components/dashboard/KpiCard";

export default function DashboardPage() {
  return (
    <AppShell businessName="Workspace Ready" activeRole="OWNER / STAFF" planCode="FREE">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Day 4 • Merchant Command Center
            </p>
            <h1 className="mt-0.5 text-xl sm:text-2xl font-bold text-white">
              Payment Verification Overview
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              Authoritative verification requires server-side evidence. Receipts and OCR are supporting evidence only.
            </p>
          </div>

          <Link
            href="/onboarding"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition shrink-0"
          >
            Configure Business & Staff
          </Link>
        </div>

        {/* KPI Grid */}
        <section aria-label="Key metrics" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Verified Today (System B)"
            value="₦0.00"
            hint="Awaiting live ingestion (Day 5–7)"
            tone="emerald"
          />
          <KpiCard
            label="Pending / Manual Review"
            value="0"
            hint="Unmatched or receipt-only items"
            tone="amber"
          />
          <KpiCard
            label="Flagged / Duplicates"
            value="0"
            hint="Server-checked anomalies"
            tone="rose"
          />
          <KpiCard
            label="Subscription Plan (System A)"
            value="FREE"
            hint="Flutterwave billing (Day 6)"
            tone="sky"
          />
        </section>

        {/* Architecture & Next Steps Card */}
        <section className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 sm:p-5 space-y-3">
          <h2 className="text-base font-semibold text-white">Verification & Billing Separation</h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs sm:text-sm">
            <div className="rounded-xl border border-slate-800 bg-[#060b14] p-3.5 space-y-1">
              <p className="font-semibold text-emerald-400">System B — Customer Payment Verification</p>
              <p className="text-slate-400">
                Tracks customer transfers (OPay, PalmPay, Moniepoint, banks) using server-side evidence levels 1–5.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#060b14] p-3.5 space-y-1">
              <p className="font-semibold text-sky-400">System A — PAYGUARD NG Subscription</p>
              <p className="text-slate-400">
                Manages business plan upgrades (`FREE` to `ENTERPRISE`) via Flutterwave with server-side verification.
              </p>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
