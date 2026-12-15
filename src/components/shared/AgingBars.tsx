"use client";

import { formatUsdCents } from "@/lib/domain/aging";
import { TreasuryForecastSummary } from "@/lib/domain/dso";

export function AgingBars({
  treasury,
}: {
  treasury: TreasuryForecastSummary;
}) {
  const maxBucket = Math.max(
    1,
    ...treasury.bucketDistribution.map((b) => b.balanceCents)
  );

  return (
    <section
      aria-label="Aging distribution and Finance control matrix"
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      <div className="lg:col-span-7 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0">
        <div className="flex items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3">
          <h2 className="font-display text-base font-bold text-[#1C1917]">
            Receivables Aging Distribution
          </h2>
          <span className="font-mono-tabular text-xs font-semibold text-[#57534E] whitespace-nowrap">
            {formatUsdCents(treasury.totalOpenArCents)} open
          </span>
        </div>

        <div className="mt-4 space-y-3">
          {treasury.bucketDistribution.map((row) => {
            const widthPct = Math.round((row.balanceCents / maxBucket) * 100);
            const barColor =
              row.bucket === "CURRENT"
                ? "bg-[#047857]"
                : row.bucket === "D1_30"
                  ? "bg-[#10B981]"
                  : row.bucket === "D31_60"
                    ? "bg-[#CA8A04]"
                    : row.bucket === "D61_90"
                      ? "bg-[#D97706]"
                      : "bg-[#991B1B]";

            return (
              <div key={row.bucket} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#1C1917]">
                    {row.label}{" "}
                    <span className="font-mono-tabular text-[#57534E]">
                      ({row.invoiceCount})
                    </span>
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#1C1917]">
                    {formatUsdCents(row.balanceCents)}
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#F5F2EA]">
                  <div
                    style={{ width: `${row.balanceCents > 0 ? Math.max(widthPct, 2) : 0}%` }}
                    className={`h-full rounded-full ${barColor}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="lg:col-span-5 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0">
        <div className="border-b border-[#E7E5E4] pb-3">
          <h2 className="font-display text-base font-bold text-[#1C1917]">
            Autopilot vs. Human Finance Gates
          </h2>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E7E5E4] text-[#57534E]">
                <th className="py-2 pr-3 font-semibold">Workflow</th>
                <th className="py-2 pr-3 font-semibold">Autopilot</th>
                <th className="py-2 font-semibold">Human Gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E4] text-[#1C1917]">
              <tr>
                <td className="py-2.5 pr-3 font-medium">Partial Wires</td>
                <td className="py-2.5 pr-3 text-[#065F46]">Ref + FIFO match</td>
                <td className="py-2.5 text-[#57534E]">Surplus review</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-medium">Active P1 Outage</td>
                <td className="py-2.5 pr-3 text-[#854D0E]">Auto Safety Hold</td>
                <td className="py-2.5 text-[#57534E]">AM / Controller override</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-medium">Disputed Lines</td>
                <td className="py-2.5 pr-3 text-[#854D0E]">Isolate undisputed</td>
                <td className="py-2.5 text-[#57534E]">Release partial ask</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-3 font-medium">90+ DPD Escalation</td>
                <td className="py-2.5 pr-3 text-[#991B1B]">Hold legal draft</td>
                <td className="py-2.5 text-[#57534E]">Controller sign-off</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
