import {
  AgingBucket,
  ArAccount,
  CollectionsPolicy,
  DunningCadence,
  SafetyHoldCode,
} from "../storage/types";
import { EvaluatedInvoice } from "./aging";

const CADENCE_RANK: Record<DunningCadence, number> = {
  NONE: 0,
  PRE_DUE_COURTESY: 1,
  FRIENDLY_NUDGE: 2,
  FIRM_REMINDER: 3,
  FINAL_NOTICE: 4,
  LEGAL_ESCALATION: 5,
};

const BUCKET_RANK: Record<AgingBucket, number> = {
  SETTLED: 0,
  CURRENT: 1,
  D1_30: 2,
  D31_60: 3,
  D61_90: 4,
  D90_PLUS: 5,
};

export interface EvaluatedAccountSummary {
  account: ArAccount;
  invoices: EvaluatedInvoice[];
  openBalanceCents: number;
  overdueBalanceCents: number;
  disputedBalanceCents: number;
  undisputedBalanceCents: number;
  maxDpd: number;
  worstBucket: AgingBucket;
  recommendedCadence: DunningCadence;
  triggeredHolds: SafetyHoldCode[];
  primarySafetyHold: SafetyHoldCode;
  isOverrideActive: boolean;
  overrideInvalidatedByNewP1: boolean;
  overrideInvalidatedByNewDispute: boolean;
  effectiveGate:
    | "BLOCKED_BY_HOLD"
    | "PARTIAL_UNDISPUTED_ONLY"
    | "NEEDS_CONTROLLER_SIGNOFF"
    | "NEEDS_AM_COAPPROVAL"
    | "READY_TO_RELEASE"
    | "SETTLED";
  releaseAudience:
    | "CUSTOMER_BILLING"
    | "ACCOUNT_MANAGER_INTERNAL"
    | "CONTROLLER_ESCALATION";
  requestableBalanceCents: number;
}

export function evaluateAccountSafetyHold(
  account: ArAccount,
  evaluatedAccountInvoices: EvaluatedInvoice[],
  policy: CollectionsPolicy
): EvaluatedAccountSummary {
  let openBalanceCents = 0;
  let overdueBalanceCents = 0;
  let disputedBalanceCents = 0;
  let undisputedBalanceCents = 0;
  let maxDpd = 0;
  let worstBucket: AgingBucket = "SETTLED";
  let recommendedCadence: DunningCadence = "NONE";

  for (const inv of evaluatedAccountInvoices) {
    openBalanceCents += inv.remainingBalanceCents;
    if (inv.dpd > 0) {
      overdueBalanceCents += inv.remainingBalanceCents;
    }
    disputedBalanceCents += inv.cappedDisputedCents;
    undisputedBalanceCents += inv.undisputedBalanceCents;
    if (inv.dpd > maxDpd) {
      maxDpd = inv.dpd;
    }
    if (BUCKET_RANK[inv.bucket] > BUCKET_RANK[worstBucket]) {
      worstBucket = inv.bucket;
    }
    if (CADENCE_RANK[inv.recommendedCadence] > CADENCE_RANK[recommendedCadence]) {
      recommendedCadence = inv.recommendedCadence;
    }
  }

  const triggeredHolds: SafetyHoldCode[] = [];
  const hasDispute = account.openLineItemDispute || disputedBalanceCents > 0;
  const hasP1 = account.activeP1TicketCount > 0;
  const hasLargeExpansion =
    openBalanceCents > 0 &&
    account.activeRenewalOrExpansionCents >
      openBalanceCents * policy.expansionRatioMultiplier;
  const needsLegalSignoff =
    policy.requireControllerSignoffOver90 &&
    recommendedCadence === "LEGAL_ESCALATION";

  if (policy.blockAutoDunningOnP1 && hasP1) {
    triggeredHolds.push("HOLD_ACTIVE_P1_INCIDENT");
  }
  if (policy.blockAutoDunningOnDispute && hasDispute) {
    triggeredHolds.push("HOLD_BILLING_DISPUTE");
  }
  if (hasLargeExpansion) {
    triggeredHolds.push("SOFT_AM_HANDOFF");
  }
  if (needsLegalSignoff) {
    triggeredHolds.push("CONTROLLER_SIGNOFF_REQUIRED");
  }

  const rawPrimaryHold: SafetyHoldCode =
    triggeredHolds[0] ?? "CLEAR_FOR_CADENCE";

  const override = account.holdOverride;
  const overrideInvalidatedByNewP1 = Boolean(
    override && account.activeP1TicketCount > override.p1CountAtOverride
  );
  const overrideInvalidatedByNewDispute = Boolean(
    override && hasDispute && !override.disputeActiveAtOverride
  );
  const isOverrideActive = Boolean(
    override &&
      !overrideInvalidatedByNewP1 &&
      !overrideInvalidatedByNewDispute
  );

  let primarySafetyHold = rawPrimaryHold;
  if (isOverrideActive && rawPrimaryHold !== "CONTROLLER_SIGNOFF_REQUIRED") {
    primarySafetyHold = "CLEAR_FOR_CADENCE";
  }

  const hasControllerSignoff = Boolean(account.controllerSignoff);
  const hasAmCoapproval = Boolean(account.amCoapproval);

  if (
    primarySafetyHold === "SOFT_AM_HANDOFF" &&
    hasAmCoapproval
  ) {
    primarySafetyHold = needsLegalSignoff && !hasControllerSignoff
      ? "CONTROLLER_SIGNOFF_REQUIRED"
      : "CLEAR_FOR_CADENCE";
  }

  let effectiveGate: EvaluatedAccountSummary["effectiveGate"] = "READY_TO_RELEASE";
  if (openBalanceCents <= 0) {
    effectiveGate = "SETTLED";
  } else if (primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT") {
    effectiveGate = "BLOCKED_BY_HOLD";
  } else if (primarySafetyHold === "HOLD_BILLING_DISPUTE") {
    effectiveGate =
      undisputedBalanceCents > 0
        ? "PARTIAL_UNDISPUTED_ONLY"
        : "BLOCKED_BY_HOLD";
  } else if (primarySafetyHold === "SOFT_AM_HANDOFF") {
    effectiveGate = "NEEDS_AM_COAPPROVAL";
  } else if (
    (primarySafetyHold === "CONTROLLER_SIGNOFF_REQUIRED" || needsLegalSignoff) &&
    !hasControllerSignoff
  ) {
    effectiveGate = "NEEDS_CONTROLLER_SIGNOFF";
  }

  let releaseAudience: EvaluatedAccountSummary["releaseAudience"] =
    "CUSTOMER_BILLING";
  if (primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT") {
    releaseAudience = "ACCOUNT_MANAGER_INTERNAL";
  } else if (
    effectiveGate === "NEEDS_CONTROLLER_SIGNOFF" ||
    recommendedCadence === "LEGAL_ESCALATION"
  ) {
    releaseAudience = "CONTROLLER_ESCALATION";
  }

  const requestableBalanceCents =
    primarySafetyHold === "HOLD_BILLING_DISPUTE" || hasDispute
      ? undisputedBalanceCents
      : openBalanceCents;

  return {
    account,
    invoices: evaluatedAccountInvoices,
    openBalanceCents,
    overdueBalanceCents,
    disputedBalanceCents,
    undisputedBalanceCents,
    maxDpd,
    worstBucket,
    recommendedCadence,
    triggeredHolds,
    primarySafetyHold,
    isOverrideActive,
    overrideInvalidatedByNewP1,
    overrideInvalidatedByNewDispute,
    effectiveGate,
    releaseAudience,
    requestableBalanceCents,
  };
}
