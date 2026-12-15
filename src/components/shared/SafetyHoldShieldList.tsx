"use client";

import Link from "next/link";
import { ShieldAlert, ArrowUpRight } from "lucide-react";
import { formatUsdCents } from "@/lib/domain/aging";
import { EvaluatedAccountSummary } from "@/lib/domain/safety-hold";
import { SafetyHoldBadge } from "./HitlBadge";

export function SafetyHoldShieldList({
  accounts,
}: {
  accounts: EvaluatedAccountSummary[];
}) {
  const shielded = accounts
    .filter(
      (s) =>
        s.openBalanceCents > 0 &&
        s.primarySafetyHold !== "CLEAR_FOR_CADENCE"
    )
    .sort((a, b) => {
      const p1Diff =
        (b.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT" ? 1 : 0) -
        (a.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT" ? 1 : 0);
      if (p1Diff !== 0) return p1Diff;
      return b.openBalanceCents - a.openBalanceCents;
    });

  return (
    <section
      aria-label="Active safety-hold accounts"
      className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 min-w-0 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert
              className="h-4 w-4 text-[#CA8A04] shrink-0"
              strokeWidth={1.75}
            />
            <h2 className="font-display text-lg font-bold tracking-tight text-[#1C1917] truncate">
              P1 &amp; Dispute Safety Holds
            </h2>
          </div>
          <span className="rounded-md border border-[#CA8A04]/40 bg-[#FEF3C7] px-2.5 py-0.5 text-xs font-mono-tabular font-semibold text-[#854D0E] whitespace-nowrap shrink-0">
            {shielded.length} shielded
          </span>
        </div>

        {shielded.length === 0 ? (
          <div className="mt-6 rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-4 text-sm text-[#57534E]">
            No active P1 outages, disputes, or legal holds are blocking collections.
          </div>
        ) : (
          <ul className="mt-3 divide-y divide-[#E7E5E4]">
            {shielded.map((s) => (
              <li key={s.account.id} className="py-3 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-[#1C1917] truncate">
                      {s.account.companyName}
                    </p>
                    <p className="mt-0.5 text-xs text-[#57534E]">
                      AM: {s.account.accountManager} &bull; {s.maxDpd} max DPD
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-tabular text-sm font-bold text-[#1C1917]">
                      {formatUsdCents(s.openBalanceCents)}
                    </p>
                    {s.disputedBalanceCents > 0 && (
                      <p className="font-mono-tabular text-[11px] text-[#9A3412]">
                        {formatUsdCents(s.undisputedBalanceCents)} undisputed
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <SafetyHoldBadge
                      hold={s.primarySafetyHold}
                      overridden={s.isOverrideActive}
                    />
                    {s.account.activeP1TicketCount > 0 && (
                      <span className="inline-flex items-center rounded border border-[#E7E5E4] bg-[#F5F2EA] px-2 py-0.5 text-[11px] font-mono-tabular text-[#1C1917] whitespace-nowrap shrink-0">
                        {s.account.p1TicketRefs.length > 0
                          ? s.account.p1TicketRefs.join(", ")
                          : `${s.account.activeP1TicketCount} P1 open`}
                      </span>
                    )}
                  </div>

                  <Link
                    href={`/collections?account=${encodeURIComponent(s.account.id)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#047857] hover:text-[#065F46] whitespace-nowrap shrink-0"
                  >
                    <span>
                      Review Gate
                      <span className="sr-only"> for {s.account.companyName}</span>
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E7E5E4] pt-3">
        <span className="text-xs text-[#57534E]">
          P1 accounts route to AM handoff instead of billing email.
        </span>
        <Link
          href="/collections"
          className="rounded-md border border-[#D6D3D1] bg-[#FCFBF7] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0"
        >
          Open Ledger
        </Link>
      </div>
    </section>
  );
}
