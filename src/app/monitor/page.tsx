"use client";

import { useState } from "react";
import { AppShell } from "@/components/shell/AppShell";

type FeedStatus = "ALL" | "UNMATCHED" | "POSSIBLE_MATCH" | "VERIFIED" | "MISMATCH" | "DUPLICATE";

interface FeedItem {
  id: string;
  senderName: string;
  senderBank: string;
  amountNgn: string;
  sourceType: string;
  evidenceLevel: number;
  status: Exclude<FeedStatus, "ALL">;
  timestampLabel: string;
}

const SAMPLE_FEED: FeedItem[] = [
  {
    id: "TXN-1001",
    senderName: "Chinedu Okafor",
    senderBank: "Moniepoint MFB",
    amountNgn: "₦45,000.00",
    sourceType: "bank_email",
    evidenceLevel: 3,
    status: "POSSIBLE_MATCH",
    timestampLabel: "Just now • Preview",
  },
  {
    id: "TXN-1002",
    senderName: "Amina Bello",
    senderBank: "OPay",
    amountNgn: "₦18,500.00",
    sourceType: "receipt_ocr",
    evidenceLevel: 1,
    status: "UNMATCHED",
    timestampLabel: "4m ago • Preview",
  },
  {
    id: "TXN-1003",
    senderName: "Tunde Bakare",
    senderBank: "GTBank",
    amountNgn: "₦120,000.00",
    sourceType: "csv_statement",
    evidenceLevel: 4,
    status: "VERIFIED",
    timestampLabel: "19m ago • Preview",
  },
];

const STATUS_BADGE: Record<Exclude<FeedStatus, "ALL">, string> = {
  VERIFIED: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  POSSIBLE_MATCH: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  UNMATCHED: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  MISMATCH: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  DUPLICATE: "border-rose-500/30 bg-rose-500/10 text-rose-300",
};

const FILTERS: FeedStatus[] = ["ALL", "UNMATCHED", "POSSIBLE_MATCH", "VERIFIED", "MISMATCH", "DUPLICATE"];

export default function MonitorPage() {
  const [selectedStatus, setSelectedStatus] = useState<FeedStatus>("ALL");

  const visibleItems =
    selectedStatus === "ALL"
      ? SAMPLE_FEED
      : SAMPLE_FEED.filter((item) => item.status === selectedStatus);

  return (
    <AppShell businessName="Workspace Ready" activeRole="OWNER / STAFF" planCode="FREE">
      <div className="space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Day 5 • System B Live Feed
          </p>
          <h1 className="mt-0.5 text-xl sm:text-2xl font-bold text-white">
            Live Payment Monitor
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Incoming transfer signals and ingestion channels. Level 1 receipt/OCR items remain supporting evidence until server verification completes.
          </p>
        </div>

        {/* Status Filter Chips */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((status) => {
            const active = selectedStatus === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setSelectedStatus(status)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-[#0d1524] text-slate-400 hover:text-slate-200"
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        {/* Feed List */}
        <div className="space-y-2.5">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-800 bg-[#0d1524] p-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-white">{item.senderName}</span>
                  <span className="text-xs text-slate-400">• {item.senderBank}</span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      STATUS_BADGE[item.status]
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {item.id} • Source: <span className="text-slate-300">{item.sourceType}</span> • Evidence L{item.evidenceLevel} • {item.timestampLabel}
                </p>
              </div>

              <div className="text-left sm:text-right shrink-0">
                <p className="text-lg font-bold text-white tabular-nums-ngn">{item.amountNgn}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
