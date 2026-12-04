"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { getActiveAccessToken } from "@/lib/supabase/browser";
import { SYSTEM_A_PLAN_LINKS, type PaidPlanCode } from "@/modules/billing/plans";

interface SubscriptionState {
plan_code?: string;
status?: string;
current_period_end?: string | null;
}

export default function BillingPage() {
const [businessId, setBusinessId] = useState("");
const [subscription, setSubscription] = useState<SubscriptionState | null>(null);
const [loading, setLoading] = useState(false);
const [errorMsg, setErrorMsg] = useState<string | null>(null);

async function handleLoadSubscription(e: FormEvent) {
e.preventDefault();
setErrorMsg(null);

if (!businessId.trim()) {
  setErrorMsg("Enter a Business UUID to load subscription status.");
  return;
}

const token = await getActiveAccessToken();
if (!token) {
  setErrorMsg("No active session found. Please sign in at /login first.");
  return;
}

setLoading(true);
try {
  const res = await fetch(
    `/api/billing/subscription?businessId=${encodeURIComponent(businessId.trim())}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  const data = await res.json();
  if (!res.ok) {
    setErrorMsg(data.error ?? "Failed to load subscription.");
  } else {
    setSubscription(data.subscription ?? { plan_code: "FREE", status: "active" });
  }
} catch {
  setErrorMsg("Network error while loading subscription.");
} finally {
  setLoading(false);
}
}

const paidCodes: PaidPlanCode[] = ["STARTER", "BUSINESS", "PROFESSIONAL"];

return (
<main className="min-h-screen bg-[#060b14] text-slate-100 px-4 py-8 max-w-4xl mx-auto space-y-6">
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
        PAYGUARD NG • System A Subscription Billing
      </p>
      <h1 className="text-2xl font-bold text-white">Plans & Flutterwave Checkout</h1>
    </div>
    <div className="flex items-center gap-3 text-xs">
      <Link href="/login" className="rounded-lg border border-slate-700 px-3 py-1.5 hover:bg-slate-800">
        Login
      </Link>
      <Link href="/monitor" className="rounded-lg border border-slate-700 px-3 py-1.5 hover:bg-slate-800">
        Monitor (System B)
      </Link>
      <Link href="/dashboard" className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950">
        Dashboard
      </Link>
    </div>
  </div>

  <form onSubmit={handleLoadSubscription} className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 flex flex-col sm:flex-row gap-3 text-sm">
    <input
      type="text"
      value={businessId}
      onChange={(e) => setBusinessId(e.target.value)}
      placeholder="Business UUID"
      className="flex-1 rounded-xl border border-slate-700 bg-[#060b14] px-3 py-2 text-white"
    />
    <button
      type="submit"
      disabled={loading}
      className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
    >
      {loading ? "Checking..." : "Check Subscription"}
    </button>
  </form>

  {subscription && (
    <div className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 text-xs space-y-1">
      <div className="text-sm font-semibold text-white">
        Current Plan: {subscription.plan_code ?? "FREE"} ({subscription.status ?? "active"})
      </div>
      <div className="text-slate-400">
        Plan upgrades are verified server-side via Flutterwave webhooks (/api/billing/webhook).
      </div>
    </div>
  )}

  {errorMsg && (
    <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
      {errorMsg}
    </div>
  )}

  <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
    {paidCodes.map((code) => {
      const plan = SYSTEM_A_PLAN_LINKS[code];
      return (
        <div key={code} className="rounded-2xl border border-slate-800 bg-[#0d1524] p-5 flex flex-col justify-between space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">{plan.code}</p>
            <h2 className="mt-1 text-xl font-bold text-white">{plan.name} Plan</h2>
            <p className="mt-2 text-xs text-slate-400">
              System A subscription checkout via Flutterwave. Separate from System B customer transfer verification.
            </p>
          </div>
          {plan.checkoutUrl && (
            <a
              href={plan.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex justify-center rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Open {plan.name} Checkout
            </a>
          )}
        </div>
      );
    })}
  </section>
</main>
);
}
