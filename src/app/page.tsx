import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[#060b14] text-slate-100 flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-xl rounded-2xl border border-slate-800 bg-[#0d1524] p-6 space-y-5">
        <div className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
          PAYGUARD NG • Nigerian Payment Verification
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
          Verify Incoming Transfers Before Releasing Goods
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed">
          Built for Nigerian retail, POS operators, and wholesale teams. Separate server-backed payment verification
          (System B) from subscription billing (System A), with strict role permissions and audit trails.
        </p>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition"
          >
            Open Dashboard
          </Link>
          <Link
            href="/onboarding"
            className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800 transition"
          >
            Business Onboarding
          </Link>
        </div>
      </div>
    </main>
  );
}
