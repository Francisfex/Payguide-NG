interface KpiCardProps {
  label: string;
  value: string;
  hint: string;
  tone?: "emerald" | "amber" | "rose" | "sky";
}

const TONE_CLASSES: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  rose: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  sky: "border-sky-500/30 bg-sky-500/10 text-sky-300",
};

export function KpiCard({ label, value, hint, tone = "sky" }: KpiCardProps) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-400">{label}</p>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TONE_CLASSES[tone]}`}>
          {tone.toUpperCase()}
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight text-white tabular-nums-ngn">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>
    </div>
  );
}
