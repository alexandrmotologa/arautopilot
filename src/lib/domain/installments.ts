import { InstallmentPlan, InstallmentTranche } from "../storage/types";
import { addUtcDays } from "./aging";

export interface BuildInstallmentScheduleInput {
  targetBalanceCents: number;
  trancheCount: number;
  downPaymentPercent: number;
  cadenceDays: number;
  startDate: string;
}

/**
 * Splits targetBalanceCents across 2..4 tranches with exact integer-cent
 * accounting so sum(tranches) === targetBalanceCents with zero rounding drift.
 */
export function buildInstallmentTranches(
  input: BuildInstallmentScheduleInput
): InstallmentTranche[] {
  if (!Number.isInteger(input.targetBalanceCents) || input.targetBalanceCents <= 0) {
    throw new Error("Target balance must be a positive integer in cents.");
  }
  if (input.trancheCount < 2 || input.trancheCount > 4) {
    throw new Error("Installment schedules support 2 to 4 tranches.");
  }
  if (input.downPaymentPercent < 0 || input.downPaymentPercent > 50) {
    throw new Error("Down payment percentage must be between 0 and 50.");
  }
  if (input.cadenceDays < 7 || input.cadenceDays > 45) {
    throw new Error("Cadence interval must be between 7 and 45 days.");
  }

  const tranches: InstallmentTranche[] = [];
  let remaining = input.targetBalanceCents;

  if (input.downPaymentPercent > 0) {
    const downPaymentCents = Math.round(
      (input.targetBalanceCents * input.downPaymentPercent) / 100
    );
    const remainingSlots = input.trancheCount - 1;
    const postDownRemaining = input.targetBalanceCents - downPaymentCents;
    const basePostDown = Math.floor(postDownRemaining / remainingSlots);
    const remainder = postDownRemaining - basePostDown * remainingSlots;

    tranches.push({
      index: 1,
      dueDate: input.startDate,
      amountCents: downPaymentCents + remainder,
      paid: false,
    });
    for (let i = 1; i < input.trancheCount; i++) {
      tranches.push({
        index: i + 1,
        dueDate: addUtcDays(input.startDate, i * input.cadenceDays),
        amountCents: basePostDown,
        paid: false,
      });
    }
    return tranches;
  }

  const base = Math.floor(remaining / input.trancheCount);
  const remainder = remaining - base * input.trancheCount;

  for (let i = 0; i < input.trancheCount; i++) {
    const amountCents = i === 0 ? base + remainder : base;
    remaining -= amountCents;
    tranches.push({
      index: i + 1,
      dueDate: addUtcDays(input.startDate, i * input.cadenceDays),
      amountCents,
      paid: false,
    });
  }

  return tranches;
}

export function sumPlanTranchesCents(plan: InstallmentPlan): number {
  return plan.tranches.reduce(
    (acc, t) => acc + (t.paid ? 0 : t.amountCents),
    0
  );
}
