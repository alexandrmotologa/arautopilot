"use client";

import { AGING_BUCKET_LABEL, SAFETY_HOLD_LABEL } from "@/lib/domain/labels";
import { EvaluatedAccountSummary } from "@/lib/domain/safety-hold";
import { AgingBucket, SafetyHoldCode } from "@/lib/storage/types";

export function AgingBucketBadge({ bucket }: { bucket: AgingBucket }) {
  const styles: Record<AgingBucket, string> = {
    SETTLED: "border-[#047857]/30 bg-[#ECFDF5] text-[#065F46]",
    CURRENT: "border-[#D6D3D1] bg-[#F5F2EA] text-[#1C1917]",
    D1_30: "border-[#CA8A04]/35 bg-[#FEF9C3] text-[#854D0E]",
    D31_60: "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]",
    D61_90: "border-[#DC2626]/30 bg-[#FEE2E2] text-[#991B1B]",
    D90_PLUS: "border-[#991B1B]/40 bg-[#FEE2E2] text-[#7F1D1D]",
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium font-mono-tabular whitespace-nowrap shrink-0 ${styles[bucket]}`}
    >
      {AGING_BUCKET_LABEL[bucket]}
    </span>
  );
}

export function SafetyHoldBadge({
  hold,
  overridden = false,
}: {
  hold: SafetyHoldCode;
  overridden?: boolean;
}) {
  if (overridden && hold === "CLEAR_FOR_CADENCE") {
    return (
      <span className="inline-flex items-center rounded border border-[#CA8A04]/40 bg-[#FEF9C3] px-2 py-0.5 text-xs font-medium text-[#854D0E] whitespace-nowrap shrink-0">
        Hold Overridden
      </span>
    );
  }

  const styles: Record<SafetyHoldCode, string> = {
    HOLD_ACTIVE_P1_INCIDENT:
      "border-[#CA8A04]/50 bg-[#FEF3C7] text-[#854D0E]",
    HOLD_BILLING_DISPUTE:
      "border-[#D97706]/45 bg-[#FFEDD5] text-[#9A3412]",
    SOFT_AM_HANDOFF:
      "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]",
    CONTROLLER_SIGNOFF_REQUIRED:
      "border-[#991B1B]/40 bg-[#FEE2E2] text-[#991B1B]",
    CLEAR_FOR_CADENCE:
      "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]",
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${styles[hold]}`}
    >
      {SAFETY_HOLD_LABEL[hold]}
    </span>
  );
}

export function GateBadge({
  gate,
}: {
  gate: EvaluatedAccountSummary["effectiveGate"];
}) {
  const map: Record<
    EvaluatedAccountSummary["effectiveGate"],
    { label: string; className: string }
  > = {
    BLOCKED_BY_HOLD: {
      label: "Dunning Paused",
      className: "border-[#CA8A04]/45 bg-[#FEF3C7] text-[#854D0E]",
    },
    PARTIAL_UNDISPUTED_ONLY: {
      label: "Undisputed Only",
      className: "border-[#D97706]/45 bg-[#FFEDD5] text-[#9A3412]",
    },
    NEEDS_CONTROLLER_SIGNOFF: {
      label: "Needs Controller Sign-Off",
      className: "border-[#991B1B]/35 bg-[#FEE2E2] text-[#991B1B]",
    },
    NEEDS_AM_COAPPROVAL: {
      label: "AM Co-Approval",
      className: "border-[#CA8A04]/40 bg-[#FEF9C3] text-[#854D0E]",
    },
    READY_TO_RELEASE: {
      label: "Ready for Release",
      className: "border-[#047857]/35 bg-[#ECFDF5] text-[#065F46]",
    },
    SETTLED: {
      label: "Settled",
      className: "border-[#D6D3D1] bg-[#F5F2EA] text-[#57534E]",
    },
  };

  const item = map[gate];
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap shrink-0 ${item.className}`}
    >
      {item.label}
    </span>
  );
}
