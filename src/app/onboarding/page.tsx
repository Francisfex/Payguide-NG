"use client";

import { getActiveAccessToken } from "@/lib/supabase/browser";
import { useState, type FormEvent } from "react";

export default function OnboardingPage() {
  const [name, setName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [category, setCategory] = useState("Supermarket / Retail");
  const [receivingBankName, setReceivingBankName] = useState("");
  const [receivingAccountNumber, setReceivingAccountNumber] = useState("");
  const [receivingAccountName, setReceivingAccountName] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);

    try {
      const token = await getActiveAccessToken();
      if (!token) { setErrorMsg("Please sign in at /login first."); return; }
      const res = await fetch("/api/businesses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name,
          category,
          receivingBankName,
          receivingAccountNumber,
          receivingAccountName,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMessage(data.error || "Sign in with a Bearer token to submit onboarding.");
      } else {
        setStatusMessage(`Business "${data.business.name}" created with owner role.`);
      }
    } catch {
      setStatusMessage("Network error while creating business.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-6">
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-lg">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
          PAYGUARD NG • Day 3 Onboarding
        </p>
        <h1 className="mt-1 text-xl font-bold text-white">Create Your Business & Receiving Account</h1>
        <p className="mt-1 text-sm text-slate-400">
          Add your business profile and receiving bank account details. Never enter bank passwords, PINs, or OTPs.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300">Business Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Adeola Mini Mart"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Business Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="Supermarket / Retail">Supermarket / Retail</option>
              <option value="Electronics & Phones">Electronics & Phones</option>
              <option value="POS Operator">POS Operator</option>
              <option value="Wholesale Distributor">Wholesale Distributor</option>
              <option value="Restaurant / Food">Restaurant / Food</option>
              <option value="Other Merchant">Other Merchant</option>
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">Receiving Bank</label>
              <input
                type="text"
                value={receivingBankName}
                onChange={(e) => setReceivingBankName(e.target.value)}
                placeholder="e.g., Moniepoint MFB"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">10-Digit Account Number</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                value={receivingAccountNumber}
                onChange={(e) => setReceivingAccountNumber(e.target.value)}
                placeholder="0123456789"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">Account Name</label>
            <input
              type="text"
              value={receivingAccountName}
              onChange={(e) => setReceivingAccountName(e.target.value)}
              placeholder="e.g., Adeola Mini Mart Enterprise"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Save Business & Continue"}
          </button>
        </form>

        {statusMessage && (
          <p className="mt-4 rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-emerald-300">
            {statusMessage}
          </p>
        )}
      </div>
    </main>
  );
}
