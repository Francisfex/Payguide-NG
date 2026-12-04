"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { getActiveAccessToken } from "@/lib/supabase/browser";

interface TxItem {
id: string;
amount_kobo?: number;
source_type?: string;
evidence_level?: number;
status?: string;
external_reference?: string | null;
sender_name?: string | null;
created_at?: string;
}

interface VerdictResponse {
status: string;
verdictLabel: string;
authoritative: boolean;
highestEvidenceLevel: number;
findings?: Array<{ check: string; passed: boolean; detail: string }>;
}

export default function MonitorPage() {
const [businessId, setBusinessId] = useState("");
const [statusFilter, setStatusFilter] = useState("ALL");
const [transactions, setTransactions] = useState<TxItem[]>([]);
const [loadingFeed, setLoadingFeed] = useState(false);

const [claimedReference, setClaimedReference] = useState("");
const [claimedAmountKobo, setClaimedAmountKobo] = useState("");
const [verdict, setVerdict] = useState<VerdictResponse | null>(null);
const [interrogating, setInterrogating] = useState(false);
const [errorMsg, setErrorMsg] = useState<string | null>(null);

async function handleLoadFeed(e?: FormEvent) {
if (e) e.preventDefault();
setErrorMsg(null);

if (!businessId.trim()) {
  setErrorMsg("Enter a Business UUID to load live transactions.");
  return;
}

const token = await getActiveAccessToken();
if (!token) {
  setErrorMsg("No active session found. Please sign in at /login first.");
  return;
}

setLoadingFeed(true);
try {
  const params = new URLSearchParams({
    businessId: businessId.trim(),
    status: statusFilter,
  });
  const res = await fetch(`/api/payments/feed?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) {
    setErrorMsg(data.error ?? "Failed to load transaction feed.");
  } else {
    setTransactions(Array.isArray(data.transactions) ? data.transactions : []);
  }
} catch {
  setErrorMsg("Network error while loading feed.");
} finally {
  setLoadingFeed(false);
}
}

async function handleInterrogate(e: FormEvent) {
e.preventDefault();
setErrorMsg(null);
setVerdict(null);

if (!businessId.trim()) {
  setErrorMsg("Enter a Business UUID first.");
  return;
}

const token = await getActiveAccessToken();
if (!token) {
  setErrorMsg("No active session found. Please sign in at /login first.");
  return;
}

setInterrogating(true);
try {
  const payload: Record<string, unknown> = {
    businessId: businessId.trim(),
  };
  if (claimedReference.trim()) payload.claimedReference = claimedReference.trim();
  const parsedAmount = Number(claimedAmountKobo);
  if (Number.isInteger(parsedAmount) && parsedAmount > 0) {
    payload.claimedAmountKobo = parsedAmount;
  }

  const res = await fetch("/api/payments/interrogate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    setErrorMsg(data.error ?? "Interrogation failed.");
  } else {
    setVerdict(data.verdict ?? null);
    await handleLoadFeed();
  }
} catch {
  setErrorMsg("Network error during interrogation.");
} finally {
  setInterrogating(false);
}
}

return (
<main className="min-h-screen bg-[#060b14] text-slate-100 px-4 py-8 max-w-4xl mx-auto space-y-6">
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
    <div>
      <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
        PAYGUARD NG • System B Live Monitor & Interrogation
      </p>
      <h1 className="text-2xl font-bold text-white">Payment Verification & Feed</h1>
    </div>
    <div className="flex items-center gap-3 text-xs">
      <Link href="/login" className="rounded-lg border border-slate-700 px-3 py-1.5 hover:bg-slate-800">
        Login
      </Link>
      <Link href="/billing" className="rounded-lg border border-slate-700 px-3 py-1.5 hover:bg-slate-800">
        Billing (System A)
      </Link>
      <Link href="/dashboard" className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950">
        Dashboard
      </Link>
    </div>
  </div>

  <form onSubmit={handleLoadFeed} className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
    <input
      type="text"
      value={businessId}
      onChange={(e) => setBusinessId(e.target.value)}
      placeholder="Business UUID"
      className="sm:col-span-2 rounded-xl border border-slate-700 bg-[#060b14] px-3 py-2 text-white"
    />
    <select
      value={statusFilter}
      onChange={(e) => setStatusFilter(e.target.value)}
      className="rounded-xl border border-slate-700 bg-[#060b14] px-3 py-2 text-white"
    >
      <option value="ALL">All Statuses</option>
      <option value="VERIFIED">VERIFIED</option>
      <option value="POSSIBLE_MATCH">POSSIBLE_MATCH</option>
      <option value="UNMATCHED">UNMATCHED</option>
      <option value="MISMATCH">MISMATCH</option>
      <option value="DUPLICATE">DUPLICATE</option>
    </select>
    <button
      type="submit"
      disabled={loadingFeed}
      className="rounded-xl bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
    >
      {loadingFeed ? "Loading..." : "Load Feed"}
    </button>
  </form>

  <form onSubmit={handleInterrogate} className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 space-y-3 text-sm">
    <h2 className="text-base font-semibold text-white">Interrogate Customer Claim / Transfer</h2>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <input
        type="text"
        value={claimedReference}
        onChange={(e) => setClaimedReference(e.target.value)}
        placeholder="Claimed / Bank Reference"
        className="rounded-xl border border-slate-700 bg-[#060b14] px-3 py-2 text-white"
      />
      <input
        type="number"
        value={claimedAmountKobo}
        onChange={(e) => setClaimedAmountKobo(e.target.value)}
        placeholder="Expected Amount (kobo, e.g. 1500000)"
        className="rounded-xl border border-slate-700 bg-[#060b14] px-3 py-2 text-white"
      />
      <button
        type="submit"
        disabled={interrogating}
        className="rounded-xl bg-sky-400 px-4 py-2 font-semibold text-slate-950 hover:bg-sky-300 disabled:opacity-60"
      >
        {interrogating ? "Interrogating..." : "Interrogate Payment"}
      </button>
    </div>

    {verdict && (
      <div className="rounded-xl border border-slate-700 bg-[#060b14] p-4 space-y-2 text-xs">
        <div className="font-bold text-white">
          Verdict: {verdict.status} — {verdict.verdictLabel}
        </div>
        <div className="text-slate-400">
          Authoritative: {String(verdict.authoritative)} • Highest Evidence Level: {verdict.highestEvidenceLevel}
        </div>
        {Array.isArray(verdict.findings) && (
          <ul className="list-disc pl-5 space-y-1 text-slate-300">
            {verdict.findings.map((f, idx) => (
              <li key={idx}>
                <span className="font-semibold">{f.check}:</span> {f.detail}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
  </form>

  {errorMsg && (
    <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
      {errorMsg}
    </div>
  )}

  <section className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 space-y-2 text-xs">
    <h2 className="text-base font-semibold text-white">Recent Server Transactions ({transactions.length})</h2>
    {transactions.length === 0 ? (
      <p className="text-slate-400">No transactions loaded yet.</p>
    ) : (
      <div className="divide-y divide-slate-800">
        {transactions.map((tx) => (
          <div key={tx.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-white">{tx.status ?? "UNMATCHED"}</span> •{" "}
              <span>{Number(tx.amount_kobo ?? 0).toLocaleString()} kobo</span> •{" "}
              <span className="text-slate-400">L{tx.evidence_level ?? 1} ({tx.source_type ?? "unknown"})</span>
            </div>
            <div className="text-slate-400">{tx.external_reference ?? tx.id}</div>
          </div>
        ))}
      </div>
    )}
  </section>
</main>
);
}
