"use client";

import { formatUsdCents } from "@/lib/domain/aging";
import { ArAccount, InstallmentPlan } from "@/lib/storage/types";

export function PrintableDoc({
  plan,
  account,
  asOfDate,
}: {
  plan: InstallmentPlan;
  account: ArAccount | undefined;
  asOfDate: string;
}) {
  return (
    <article className="print-only-doc rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-6 text-[#1C1917]">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E7E5E4] pb-4">
        <div>
          <h3 className="font-display text-lg font-bold text-[#1C1917]">
            Payment Plan Schedule: {plan.companyName}
          </h3>
          <p className="mt-1 text-xs text-[#57534E]">
            Agreement {plan.id} &bull; Effective {asOfDate}
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded border px-2.5 py-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
            plan.status === "APPROVED"
              ? "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]"
              : "border-[#CA8A04]/45 bg-[#FEF3C7] text-[#854D0E]"
          }`}
        >
          {plan.status === "APPROVED" ? "Finance Approved" : "Draft Schedule"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
          <p className="text-[#57534E]">Scheduled Balance</p>
          <p className="mt-0.5 font-mono-tabular text-base font-bold text-[#1C1917]">
            {formatUsdCents(plan.targetBalanceCents)}
          </p>
        </div>
        <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
          <p className="text-[#57534E]">Billing Contact</p>
          <p className="mt-0.5 font-semibold text-[#1C1917]">
            {account?.billingContact ?? "Accounts Payable"}
          </p>
          <p className="font-mono-tabular text-[11px] text-[#57534E]">
            {account?.billingEmail ?? "ap@customer.com"}
          </p>
        </div>
        <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
          <p className="text-[#57534E]">Cadence &amp; Down Payment</p>
          <p className="mt-0.5 font-mono-tabular font-semibold text-[#1C1917]">
            Every {plan.cadenceDays}d ({plan.downPaymentPercent}% upfront)
          </p>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#E7E5E4] text-[#57534E]">
              <th className="py-2 pr-3 font-semibold">Tranche</th>
              <th className="py-2 pr-3 font-semibold">Due Date</th>
              <th className="py-2 pr-3 font-semibold">Amount</th>
              <th className="py-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E7E5E4]">
            {plan.tranches.map((t) => (
              <tr key={t.index}>
                <td className="py-2.5 pr-3 font-medium">Tranche {t.index}</td>
                <td className="py-2.5 pr-3 font-mono-tabular">{t.dueDate}</td>
                <td className="py-2.5 pr-3 font-mono-tabular font-semibold">
                  {formatUsdCents(t.amountCents)}
                </td>
                <td className="py-2.5">
                  <span
                    className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                      t.paid
                        ? "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]"
                        : "border-[#D6D3D1] bg-[#F5F2EA] text-[#1C1917]"
                    }`}
                  >
                    {t.paid ? "Settled" : "Scheduled"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
