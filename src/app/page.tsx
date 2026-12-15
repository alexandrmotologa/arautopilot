"use client";

import Link from "next/link";
import { ArrowRight, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { AgingBars } from "@/components/shared/AgingBars";
import { AuditOutbox } from "@/components/shared/AuditOutbox";
import { SafetyHoldShieldList } from "@/components/shared/SafetyHoldShieldList";
import { WeightedRunwayChart } from "@/components/shared/WeightedRunwayChart";
import { formatUsdCents } from "@/lib/domain/aging";
import { useWorkspace } from "@/lib/storage/store";

export default function CommandCenterPage() {
  const { workspace, treasury, loading } = useWorkspace();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
            Treasury Receivables &amp; Cashflow Runway
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            30/60-day weighted collections forecast alongside P1-incident and dispute safety holds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/collections"
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3.5 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#047857] shrink-0" strokeWidth={1.75} />
            <span>Triage Aging Ledger</span>
          </Link>
          <Link
            href="/forecast"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Model Installment Plan</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7 h-80 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] animate-pulse" />
          <div className="lg:col-span-5 h-80 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] animate-pulse" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 flex">
            <div className="w-full">
              <WeightedRunwayChart
                treasury={treasury}
                asOfDate={workspace.asOfDate}
              />
            </div>
          </div>
          <div className="lg:col-span-5 flex">
            <div className="w-full">
              <SafetyHoldShieldList accounts={treasury.accountSummaries} />
            </div>
          </div>
        </div>
      )}

      <section
        aria-label="Key receivables metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4">
          <p className="text-xs font-medium text-[#57534E]">Total Open AR</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#1C1917]">
            {formatUsdCents(treasury.totalOpenArCents)}
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            {workspace.invoices.length} tracked invoices
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4">
          <p className="text-xs font-medium text-[#57534E]">
            Overdue (&gt;{workspace.policy.d1MaxDays} DPD)
          </p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#854D0E]">
            {formatUsdCents(treasury.overdueOver30Cents)}
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            {formatUsdCents(treasury.disputedArCents)} disputed balance isolated
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4">
          <p className="text-xs font-medium text-[#57534E]">Active Safety Holds</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#1C1917]">
            {treasury.activeP1HoldCount + treasury.activeDisputeHoldCount} accounts
          </p>
          <p className="mt-1 text-xs text-[#57534E]">
            {treasury.activeP1HoldCount} P1 outage &bull; {treasury.activeDisputeHoldCount} dispute
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4">
          <p className="text-xs font-medium text-[#57534E]">Current vs. 60d DSO</p>
          <p className="mt-1 font-mono-tabular text-2xl font-bold text-[#047857]">
            {treasury.currentDsoDays.toFixed(1)}d{" "}
            <ArrowRight className="inline h-4 w-4 text-[#57534E]" strokeWidth={1.75} />{" "}
            {treasury.projected60dDsoDays.toFixed(1)}d
          </p>
          <p className="mt-1 text-xs text-[#065F46] font-medium">
            {treasury.projected60dDsoDropDays.toFixed(1)} days projected DSO drop
          </p>
        </div>
      </section>

      <AgingBars treasury={treasury} />
      <AuditOutbox />
    </div>
  );
}
