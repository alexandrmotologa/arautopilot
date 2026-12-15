import {
  AgingBucket,
  ArInvoice,
  CollectionsPolicy,
  DunningCadence,
} from "../storage/types";

const MS_PER_DAY = 86_400_000;

/** Parse YYYY-MM-DD strictly at UTC midnight to avoid local timezone drift. */
export function parseUtcDateMs(isoDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) {
    throw new Error(`Invalid ISO date '${isoDate}'. Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const verify = new Date(ms);
  if (
    verify.getUTCFullYear() !== year ||
    verify.getUTCMonth() !== month - 1 ||
    verify.getUTCDate() !== day
  ) {
    throw new Error(`Invalid calendar date '${isoDate}'.`);
  }
  return ms;
}

export function addUtcDays(isoDate: string, deltaDays: number): string {
  const ms = parseUtcDateMs(isoDate) + deltaDays * MS_PER_DAY;
  return new Date(ms).toISOString().slice(0, 10);
}

export function computeDaysPastDue(
  dueDate: string,
  asOfDate: string,
  remainingBalanceCents: number
): number {
  if (remainingBalanceCents <= 0) return 0;
  const dueMs = parseUtcDateMs(dueDate);
  const asOfMs = parseUtcDateMs(asOfDate);
  if (asOfMs <= dueMs) return 0;
  return Math.floor((asOfMs - dueMs) / MS_PER_DAY);
}

export function computeDaysUntilDue(dueDate: string, asOfDate: string): number {
  const dueMs = parseUtcDateMs(dueDate);
  const asOfMs = parseUtcDateMs(asOfDate);
  if (dueMs <= asOfMs) return 0;
  return Math.ceil((dueMs - asOfMs) / MS_PER_DAY);
}

export function classifyAgingBucket(
  dpd: number,
  remainingBalanceCents: number,
  policy: CollectionsPolicy
): AgingBucket {
  if (remainingBalanceCents <= 0) return "SETTLED";
  if (dpd <= 0) return "CURRENT";
  if (dpd <= policy.d1MaxDays) return "D1_30";
  if (dpd <= policy.d2MaxDays) return "D31_60";
  if (dpd <= policy.d3MaxDays) return "D61_90";
  return "D90_PLUS";
}

export function cadenceForBucket(
  bucket: AgingBucket,
  daysUntilDue: number
): DunningCadence {
  switch (bucket) {
    case "SETTLED":
      return "NONE";
    case "CURRENT":
      return daysUntilDue <= 5 ? "PRE_DUE_COURTESY" : "NONE";
    case "D1_30":
      return "FRIENDLY_NUDGE";
    case "D31_60":
      return "FIRM_REMINDER";
    case "D61_90":
      return "FINAL_NOTICE";
    case "D90_PLUS":
      return "LEGAL_ESCALATION";
  }
}

export interface EvaluatedInvoice extends ArInvoice {
  remainingBalanceCents: number;
  cappedDisputedCents: number;
  undisputedBalanceCents: number;
  dpd: number;
  daysUntilDue: number;
  bucket: AgingBucket;
  recommendedCadence: DunningCadence;
}

export function evaluateInvoice(
  invoice: ArInvoice,
  asOfDate: string,
  policy: CollectionsPolicy
): EvaluatedInvoice {
  const remainingBalanceCents = Math.max(
    0,
    invoice.invoiceAmountCents -
      invoice.verifiedPaymentsCents -
      invoice.creditNotesCents
  );
  const cappedDisputedCents = Math.min(
    remainingBalanceCents,
    Math.max(0, invoice.disputedAmountCents)
  );
  const undisputedBalanceCents = Math.max(
    0,
    remainingBalanceCents - cappedDisputedCents
  );
  const dpd = computeDaysPastDue(invoice.dueDate, asOfDate, remainingBalanceCents);
  const daysUntilDue =
    remainingBalanceCents > 0 ? computeDaysUntilDue(invoice.dueDate, asOfDate) : 0;
  const bucket = classifyAgingBucket(dpd, remainingBalanceCents, policy);
  const recommendedCadence = cadenceForBucket(bucket, daysUntilDue);

  return {
    ...invoice,
    remainingBalanceCents,
    cappedDisputedCents,
    undisputedBalanceCents,
    dpd,
    daysUntilDue,
    bucket,
    recommendedCadence,
  };
}

export function formatUsdCents(cents: number): string {
  const negative = cents < 0;
  const absDollars = Math.abs(cents) / 100;
  const formatted = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absDollars);
  return negative ? `-${formatted}` : formatted;
}

export function formatUsdCompact(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(cents) / 100;
  if (abs >= 1_000_000) {
    return `${negative ? "-" : ""}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${negative ? "-" : ""}$${(abs / 1_000).toFixed(1)}k`;
  }
  return formatUsdCents(cents);
}
