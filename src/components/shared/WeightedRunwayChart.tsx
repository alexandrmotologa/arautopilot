"use client";

import { useState } from "react";
import { TrendingDown } from "lucide-react";
import { formatUsdCompact, formatUsdCents } from "@/lib/domain/aging";
import { TreasuryForecastSummary } from "@/lib/domain/dso";

export function WeightedRunwayChart({
  treasury,
  asOfDate,
}: {
  treasury: TreasuryForecastSummary;
  asOfDate: string;
}) {
  const [horizon, setHorizon] = useState<"30d" | "60d">("60d");

  const visibleWindows =
    horizon === "30d"
      ? treasury.runwayWindows.slice(0, 2)
      : treasury.runwayWindows;

  const maxTotal = Math.max(
    1,
    ...visibleWindows.map((w) => w.totalProjectedCents + w.heldDeferredCents)
  );

  const horizonInflowCents =
    horizon === "30d"
      ? treasury.projected30dInflowCents
      : treasury.projected60dInflowCents;
  const horizonDsoDays =
    horizon === "30d"
      ? treasury.projected30dDsoDays
      : treasury.projected60dDsoDays;
  const horizonDropDays =
    horizon === "30d"
      ? treasury.projected30dDsoDropDays
      : treasury.projected60dDsoDropDays;

  return (
    <section
      aria-label="Weighted cashflow collection runway"
      className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0 flex flex-col justify-between"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold tracking-tight text-[#1C1917]">
              Weighted Cashflow Collection Runway
            </h2>
            <p className="mt-0.5 text-xs text-[#57534E]">
              As of {asOfDate} across regular bucket probabilities and contracted installments
            </p>
          </div>

          <div
            role="group"
            aria-label="Forecast horizon"
            className="inline-flex rounded-lg border border-[#E7E5E4] bg-[#F5F2EA] p-0.5 shrink-0"
          >
            <button
              type="button"
              onClick={() => setHorizon("30d")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                horizon === "30d"
                  ? "bg-[#047857] text-[#FFFFFF]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              30-Day Runway
            </button>
            <button
              type="button"
              onClick={() => setHorizon("60d")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                horizon === "60d"
                  ? "bg-[#047857] text-[#FFFFFF]"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              60-Day Runway
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 border-y border-[#E7E5E4] py-3">
          <div>
            <p className="text-xs font-medium text-[#57534E]">
              Projected {horizon === "30d" ? "30d" : "60d"} Cash Inflow
            </p>
            <p className="mt-0.5 font-mono-tabular text-2xl font-bold text-[#047857]">
              {formatUsdCents(horizonInflowCents)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#57534E]">
              Installments Committed
            </p>
            <p className="mt-0.5 font-mono-tabular text-2xl font-bold text-[#854D0E]">
              {formatUsdCents(treasury.scheduledInstallment60dCents)}
            </p>
          </div>
          <div>
            <p className="text-xs font-medium text-[#57534E]">
              Target DSO After {horizon === "30d" ? "30d" : "60d"}
            </p>
            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono-tabular text-2xl font-bold text-[#1C1917]">
                {horizonDsoDays.toFixed(1)}d
              </span>
              <span className="inline-flex items-center gap-1 rounded bg-[#ECFDF5] px-1.5 py-0.5 text-xs font-mono-tabular font-semibold text-[#065F46] whitespace-nowrap">
                <TrendingDown className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                -{horizonDropDays.toFixed(1)}d
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 space-y-3.5">
          {visibleWindows.map((win) => {
            const basePct = Math.round((win.baseWeightedCents / maxTotal) * 100);
            const instPct = Math.round((win.installmentCents / maxTotal) * 100);
            const heldPct = Math.round((win.heldDeferredCents / maxTotal) * 100);

            return (
              <div key={win.id} className="space-y-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#1C1917]">{win.label}</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono-tabular">
                    <span className="text-[#065F46] font-semibold">
                      +{formatUsdCompact(win.totalProjectedCents)} expected
                    </span>
                    <span className="text-[#57534E]">
                      Cumul. {formatUsdCompact(win.cumulativeProjectedCents)}
                    </span>
                  </div>
                </div>

                <div
                  className="flex h-6 w-full overflow-hidden rounded-md border border-[#E7E5E4] bg-[#FCFBF7]"
                  role="img"
                  aria-label={`${win.label}: ${formatUsdCents(win.baseWeightedCents)} base weighted, ${formatUsdCents(win.installmentCents)} installment tranches`}
                >
                  {basePct > 0 && (
                    <div
                      style={{ width: `${Math.max(basePct, 3)}%` }}
                      className="h-full bg-[#047857] transition-all duration-300"
                      title={`Weighted Invoices: ${formatUsdCents(win.baseWeightedCents)}`}
                    />
                  )}
                  {instPct > 0 && (
                    <div
                      style={{ width: `${Math.max(instPct, 3)}%` }}
                      className="h-full bg-[#CA8A04] transition-all duration-300"
                      title={`Scheduled Installments: ${formatUsdCents(win.installmentCents)}`}
                    />
                  )}
                  {heldPct > 0 && (
                    <div
                      style={{ width: `${Math.max(heldPct, 2)}%` }}
                      className="h-full bg-[#D6D3D1] transition-all duration-300"
                      title={`Deferred under P1/Dispute Hold: ${formatUsdCents(win.heldDeferredCents)}`}
                    />
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono-tabular text-[#57534E]">
                  <span>Base {formatUsdCents(win.baseWeightedCents)}</span>
                  {win.installmentCents > 0 && (
                    <span className="text-[#854D0E] font-medium">
                      Installments {formatUsdCents(win.installmentCents)}
                    </span>
                  )}
                  {win.heldDeferredCents > 0 && (
                    <span>Deferred/Hold {formatUsdCents(win.heldDeferredCents)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-4 border-t border-[#E7E5E4] pt-3 text-xs text-[#57534E]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#047857] shrink-0" />
          <span>Weighted Open AR</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#CA8A04] shrink-0" />
          <span>Installment Tranches</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#D6D3D1] shrink-0" />
          <span>P1 / Dispute Deferred</span>
        </span>
      </div>
    </section>
  );
}
