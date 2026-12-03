"use client";

import { useState } from "react";
import { AppShell } from "@/components/shell/AppShell";

const PLANS = [
  { code: "FREE", name: "Free", monthly: "₦0", note: "Starter preview & basic setup" },
  { code: "STARTER", name: "Starter", monthly: "₦5,000", note: "Small retail & single POS" },
  { code: "BUSINESS", name: "Business", monthly: "₦15,000", note: "Multi-staff & bank email ingestion" },
  { code: "PROFESSIONAL", name: "Professional", monthly: "₦35,000", note: "High volume & audit exports" },
  { code: "ENTERPRISE", name: "Enterprise", monthly: "Custom", note: "Dedicated multi-branch operations" },
] as const;

export default function BillingPage() {
  const [selectedPlan, setSelectedPlan] = useState<string>("STARTER");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [message, setMessage] = useState<string | null>(null);

  function handleSelectPreview(code: string) {
    setSelectedPlan(code);
    setMessage(
      `Selected ${code} (${billingCycle}) under System A (Flutterwave subscription billing). Checkout requires an authenticated owner/admin session.`
    );
  }

  return (
    <AppShell businessName="Workspace Ready" activeRole="OWNER / STAFF" planCode="FREE">
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-400">
              Day 6 • System A Subscription Billing
            </p>
            <h1 className="mt-0.5 text-xl sm:text-2xl font-bold text-white">
              PAYGUARD NG Plans & Flutterwave Billing
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">
              System A covers your business subscription to PAYGUARD NG—completely separate from System B customer payment verification.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-800 bg-[#0d1524] p-1 self-start">
            <button
              type="button"
              onClick={() => setBillingCycle("monthly")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                billingCycle === "monthly" ? "bg-sky-500 text-slate-950" : "text-slate-400"
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle("annual")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                billingCycle === "annual" ? "bg-sky-500 text-slate-950" : "text-slate-400"
              }`}
            >
              Annual
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLANS.map((plan) => {
            const active = selectedPlan === plan.code;
            return (
              <div
                key={plan.code}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${
                  active
                    ? "border-sky-500/50 bg-[#0d1524]"
                    : "border-slate-800 bg-[#0d1524]/80"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white">{plan.name}</span>
                    <span className="text-xs font-semibold text-sky-300">{plan.code}</span>
                  </div>
                  <p className="mt-2 text-2xl font-bold text-white tabular-nums-ngn">
                    {plan.monthly}
                    <span className="text-xs font-normal text-slate-400">
                      {plan.monthly === "Custom" ? "" : ` / ${billingCycle === "annual" ? "yr" : "mo"}`}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400">{plan.note}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectPreview(plan.code)}
                  className={`w-full rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    active
                      ? "bg-sky-500 text-slate-950 hover:bg-sky-400"
                      : "border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  }`}
                >
                  {active ? `Selected: ${plan.code}` : `Choose ${plan.name}`}
                </button>
              </div>
            );
          })}
        </div>

        {message && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3.5 text-xs text-sky-200">
            {message}
          </div>
        )}
      </div>
    </AppShell>
  );
}
