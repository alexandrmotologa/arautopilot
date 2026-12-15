import {
  AgingBucket,
  ArWorkspaceState,
  CollectionsPolicy,
  InstallmentPlan,
} from "../storage/types";
import { evaluateInvoice, parseUtcDateMs } from "./aging";
import { sumPlanTranchesCents } from "./installments";
import { EvaluatedAccountSummary, evaluateAccountSafetyHold } from "./safety-hold";

export interface RunwayWindowPoint {
  id: "D1_15" | "D16_30" | "D31_45" | "D46_60";
  label: string;
  baseWeightedCents: number;
  installmentCents: number;
  totalProjectedCents: number;
  cumulativeProjectedCents: number;
}

export interface AgingBucketSummary {
  bucket: AgingBucket;
  label: string;
  balanceCents: number;
  invoiceCount: number;
  weightedExpectedCents: number;
}

export interface TreasuryForecastSummary {
  totalOpenArCents: number;
  overdueOver30Cents: number;
  overdueAnyCents: number;
  disputedArCents: number;
  heldByP1OrDisputeCents: number;
  activeP1HoldCount: number;
  activeDisputeHoldCount: number;
  softAmHandoffCount: number;
  controllerSignoffCount: number;
  currentDsoDays: number;
  projected30dDsoDays: number;
  projected60dDsoDays: number;
  projected30dDsoDropDays: number;
  projected60dDsoDropDays: number;
  projected30dInflowCents: number;
  projected60dInflowCents: number;
  scheduledInstallment60dCents: number;
  overdueInstallmentTrancheCount: number;
  overdueInstallmentCents: number;
  runwayWindows: RunwayWindowPoint[];
  bucketDistribution: AgingBucketSummary[];
  accountSummaries: EvaluatedAccountSummary[];
}

const MS_PER_DAY = 86_400_000;

export function calculateDsoDays(
  openReceivablesCents: number,
  trailing90DayCreditSalesCents: number
): number {
  if (trailing90DayCreditSalesCents <= 0 || openReceivablesCents <= 0) {
    return 0;
  }
  const raw = (openReceivablesCents / trailing90DayCreditSalesCents) * 90;
  return Math.round(raw * 10) / 10;
}

function getBucketWeight(
  bucket: AgingBucket,
  policy: CollectionsPolicy
): number {
  switch (bucket) {
    case "SETTLED":
      return 0;
    case "CURRENT":
      return policy.weights.CURRENT;
    case "D1_30":
      return policy.weights.D1_30;
    case "D31_60":
      return policy.weights.D31_60;
    case "D61_90":
      return policy.weights.D61_90;
    case "D90_PLUS":
      return policy.weights.D90_PLUS;
  }
}

function mapDaysOffsetToWindow(daysOffset: number): 0 | 1 | 2 | 3 | null {
  if (daysOffset <= 15) return 0;
  if (daysOffset <= 30) return 1;
  if (daysOffset <= 45) return 2;
  if (daysOffset <= 60) return 3;
  return null;
}

export function evaluateWorkspaceTreasury(
  state: ArWorkspaceState
): TreasuryForecastSummary {
  const evaluatedInvoices = state.invoices.map((inv) =>
    evaluateInvoice(inv, state.asOfDate, state.policy)
  );

  const invoicesByAccount = new Map<string, typeof evaluatedInvoices>();
  for (const inv of evaluatedInvoices) {
    const arr = invoicesByAccount.get(inv.accountId) ?? [];
    arr.push(inv);
    invoicesByAccount.set(inv.accountId, arr);
  }

  const accountSummaries: EvaluatedAccountSummary[] = state.accounts.map((acc) =>
    evaluateAccountSafetyHold(
      acc,
      invoicesByAccount.get(acc.id) ?? [],
      state.policy
    )
  );

  const summaryByAccountId = new Map(
    accountSummaries.map((s) => [s.account.id, s])
  );

  const activePlansByAccount = new Map<string, InstallmentPlan>();
  for (const plan of state.installmentPlans) {
    if (plan.status !== "COMPLETED" && sumPlanTranchesCents(plan) > 0) {
      activePlansByAccount.set(plan.accountId, plan);
    }
  }

  let totalOpenArCents = 0;
  let overdueOver30Cents = 0;
  let overdueAnyCents = 0;
  let disputedArCents = 0;
  let heldByP1OrDisputeCents = 0;
  let activeP1HoldCount = 0;
  let activeDisputeHoldCount = 0;
  let softAmHandoffCount = 0;
  let controllerSignoffCount = 0;

  for (const s of accountSummaries) {
    totalOpenArCents += s.openBalanceCents;
    disputedArCents += s.disputedBalanceCents;
    for (const inv of s.invoices) {
      if (inv.dpd > 0) overdueAnyCents += inv.remainingBalanceCents;
      if (inv.dpd > state.policy.d1MaxDays) {
        overdueOver30Cents += inv.remainingBalanceCents;
      }
    }
    if (s.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT") {
      activeP1HoldCount += 1;
      heldByP1OrDisputeCents += s.openBalanceCents;
    } else if (s.primarySafetyHold === "HOLD_BILLING_DISPUTE") {
      activeDisputeHoldCount += 1;
      heldByP1OrDisputeCents += s.disputedBalanceCents;
    } else if (s.primarySafetyHold === "SOFT_AM_HANDOFF") {
      softAmHandoffCount += 1;
    }
    if (s.effectiveGate === "NEEDS_CONTROLLER_SIGNOFF") {
      controllerSignoffCount += 1;
    }
  }

  const windows: RunwayWindowPoint[] = [
    {
      id: "D1_15",
      label: "Days 1-15",
      baseWeightedCents: 0,
      installmentCents: 0,
      totalProjectedCents: 0,
      cumulativeProjectedCents: 0,
    },
    {
      id: "D16_30",
      label: "Days 16-30",
      baseWeightedCents: 0,
      installmentCents: 0,
      totalProjectedCents: 0,
      cumulativeProjectedCents: 0,
    },
    {
      id: "D31_45",
      label: "Days 31-45",
      baseWeightedCents: 0,
      installmentCents: 0,
      totalProjectedCents: 0,
      cumulativeProjectedCents: 0,
    },
    {
      id: "D46_60",
      label: "Days 46-60",
      baseWeightedCents: 0,
      installmentCents: 0,
      totalProjectedCents: 0,
      cumulativeProjectedCents: 0,
    },
  ];

  const bucketStats = new Map<
    AgingBucket,
    { balanceCents: number; invoiceCount: number; weightedExpectedCents: number }
  >([
    ["CURRENT", { balanceCents: 0, invoiceCount: 0, weightedExpectedCents: 0 }],
    ["D1_30", { balanceCents: 0, invoiceCount: 0, weightedExpectedCents: 0 }],
    ["D31_60", { balanceCents: 0, invoiceCount: 0, weightedExpectedCents: 0 }],
    ["D61_90", { balanceCents: 0, invoiceCount: 0, weightedExpectedCents: 0 }],
    ["D90_PLUS", { balanceCents: 0, invoiceCount: 0, weightedExpectedCents: 0 }],
  ]);

  const asOfMs = parseUtcDateMs(state.asOfDate);

  // Distribute probability-weighted open receivables across the 60-day runway.
  for (const inv of evaluatedInvoices) {
    if (inv.remainingBalanceCents <= 0) continue;

    const accSummary = summaryByAccountId.get(inv.accountId);
    const hasActiveP1Hold =
      accSummary?.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT";
    const bucketWeight = getBucketWeight(inv.bucket, state.policy);
    const disputedExpected = Math.round(
      inv.cappedDisputedCents * state.policy.weights.DISPUTED
    );

    // Scale down regular bucket expectation proportionally when an active
    // installment plan already covers undisputed receivables on this account.
    const plan = activePlansByAccount.get(inv.accountId);
    let uncoveredRatio = 1;
    if (plan && accSummary && accSummary.undisputedBalanceCents > 0) {
      const remainingPlanPrincipal = sumPlanTranchesCents(plan);
      uncoveredRatio = Math.max(
        0,
        1 - remainingPlanPrincipal / accSummary.undisputedBalanceCents
      );
    }

    const undisputedExpected = Math.round(
      inv.undisputedBalanceCents * bucketWeight * uncoveredRatio
    );
    const totalExpected = disputedExpected + Math.round(inv.undisputedBalanceCents * bucketWeight);

    const bucketEntry = bucketStats.get(inv.bucket);
    if (bucketEntry) {
      bucketEntry.balanceCents += inv.remainingBalanceCents;
      bucketEntry.invoiceCount += 1;
      bucketEntry.weightedExpectedCents += totalExpected;
    }

    if (undisputedExpected > 0) {
      if (hasActiveP1Hold) {
        const deferredShare = Math.round(
          undisputedExpected * state.policy.p1DeferralShare
        );
        const nearTermShare = undisputedExpected - deferredShare;
        windows[1].baseWeightedCents += nearTermShare;
        windows[2].baseWeightedCents += Math.round(deferredShare * 0.6);
        windows[3].baseWeightedCents +=
          deferredShare - Math.round(deferredShare * 0.6);
      } else if (inv.bucket === "CURRENT") {
        const idx = mapDaysOffsetToWindow(inv.daysUntilDue);
        if (idx !== null) {
          windows[idx].baseWeightedCents += undisputedExpected;
        } else {
          // Invoice due beyond 60 days stays outside the 60-day runway
        }
      } else if (inv.bucket === "D1_30") {
        const w1 = Math.round(undisputedExpected * 0.62);
        windows[0].baseWeightedCents += w1;
        windows[1].baseWeightedCents += undisputedExpected - w1;
      } else if (inv.bucket === "D31_60") {
        const w1 = Math.round(undisputedExpected * 0.35);
        const w2 = Math.round(undisputedExpected * 0.45);
        windows[0].baseWeightedCents += w1;
        windows[1].baseWeightedCents += w2;
        windows[2].baseWeightedCents += undisputedExpected - w1 - w2;
      } else if (inv.bucket === "D61_90") {
        const w2 = Math.round(undisputedExpected * 0.45);
        const w3 = Math.round(undisputedExpected * 0.35);
        windows[1].baseWeightedCents += w2;
        windows[2].baseWeightedCents += w3;
        windows[3].baseWeightedCents += undisputedExpected - w2 - w3;
      } else {
        const w3 = Math.round(undisputedExpected * 0.4);
        windows[2].baseWeightedCents += w3;
        windows[3].baseWeightedCents += undisputedExpected - w3;
      }
    }

    // Disputed lines settle later (Days 31-60) after dispute resolution.
    if (disputedExpected > 0) {
      const dw3 = Math.round(disputedExpected * 0.5);
      windows[2].baseWeightedCents += dw3;
      windows[3].baseWeightedCents += disputedExpected - dw3;
    }
  }

  let scheduledInstallment60dCents = 0;
  let overdueInstallmentTrancheCount = 0;
  let overdueInstallmentCents = 0;

  for (const plan of state.installmentPlans) {
    if (plan.status === "COMPLETED") continue;
    const reliability = plan.status === "APPROVED" ? 0.94 : 0.82;
    for (const tranche of plan.tranches) {
      if (tranche.paid) continue;
      const dueMs = parseUtcDateMs(tranche.dueDate);
      const rawOffsetDays = Math.ceil((dueMs - asOfMs) / MS_PER_DAY);
      if (rawOffsetDays <= 0) {
        overdueInstallmentTrancheCount += 1;
        overdueInstallmentCents += tranche.amountCents;
      }
      const offsetDays = Math.max(1, rawOffsetDays);
      const idx = mapDaysOffsetToWindow(offsetDays);
      const weightedTranche = Math.round(tranche.amountCents * reliability);
      if (idx !== null) {
        windows[idx].installmentCents += weightedTranche;
        scheduledInstallment60dCents += weightedTranche;
      }
    }
  }

  let cumulative = 0;
  for (const w of windows) {
    w.totalProjectedCents = w.baseWeightedCents + w.installmentCents;
    cumulative += w.totalProjectedCents;
    w.cumulativeProjectedCents = cumulative;
  }

  const projected30dInflowCents = windows[1].cumulativeProjectedCents;
  const projected60dInflowCents = windows[3].cumulativeProjectedCents;

  const currentDsoDays = calculateDsoDays(
    totalOpenArCents,
    state.trailing90DayCreditSalesCents
  );
  const projected30dOpenAr = Math.max(
    0,
    totalOpenArCents - projected30dInflowCents
  );
  const projected60dOpenAr = Math.max(
    0,
    totalOpenArCents - projected60dInflowCents
  );

  const projected30dDsoDays = calculateDsoDays(
    projected30dOpenAr,
    state.trailing90DayCreditSalesCents
  );
  const projected60dDsoDays = calculateDsoDays(
    projected60dOpenAr,
    state.trailing90DayCreditSalesCents
  );

  const bucketLabels: Record<AgingBucket, string> = {
    SETTLED: "Settled",
    CURRENT: "Current (0 DPD)",
    D1_30: `1-${state.policy.d1MaxDays} DPD`,
    D31_60: `${state.policy.d1MaxDays + 1}-${state.policy.d2MaxDays} DPD`,
    D61_90: `${state.policy.d2MaxDays + 1}-${state.policy.d3MaxDays} DPD`,
    D90_PLUS: `${state.policy.d3MaxDays + 1}+ DPD`,
  };

  const bucketOrder: AgingBucket[] = [
    "CURRENT",
    "D1_30",
    "D31_60",
    "D61_90",
    "D90_PLUS",
  ];

  const bucketDistribution: AgingBucketSummary[] = bucketOrder.map((b) => {
    const stat = bucketStats.get(b)!;
    return {
      bucket: b,
      label: bucketLabels[b],
      balanceCents: stat.balanceCents,
      invoiceCount: stat.invoiceCount,
      weightedExpectedCents: stat.weightedExpectedCents,
    };
  });

  return {
    totalOpenArCents,
    overdueOver30Cents,
    overdueAnyCents,
    disputedArCents,
    heldByP1OrDisputeCents,
    activeP1HoldCount,
    activeDisputeHoldCount,
    softAmHandoffCount,
    controllerSignoffCount,
    currentDsoDays,
    projected30dDsoDays,
    projected60dDsoDays,
    projected30dDsoDropDays:
      Math.round((currentDsoDays - projected30dDsoDays) * 10) / 10,
    projected60dDsoDropDays:
      Math.round((currentDsoDays - projected60dDsoDays) * 10) / 10,
    projected30dInflowCents,
    projected60dInflowCents,
    scheduledInstallment60dCents,
    overdueInstallmentTrancheCount,
    overdueInstallmentCents,
    runwayWindows: windows,
    bucketDistribution,
    accountSummaries,
  };
}
