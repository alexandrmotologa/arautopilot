import { describe, expect, it } from "vitest";
import {
  addUtcDays,
  classifyAgingBucket,
  computeDaysPastDue,
  evaluateInvoice,
  formatUsdCents,
} from "../src/lib/domain/aging";
import { DEFAULT_COLLECTIONS_POLICY } from "../src/lib/data/seed";

describe("aging and integer-cent balance math", () => {
  it("computes UTC calendar days past due without timezone drift", () => {
    expect(computeDaysPastDue("2026-12-15", "2026-12-15", 100_00)).toBe(0);
    expect(computeDaysPastDue("2026-12-20", "2026-12-15", 100_00)).toBe(0);
    expect(computeDaysPastDue("2026-11-15", "2026-12-15", 100_00)).toBe(30);
    expect(computeDaysPastDue("2026-09-08", "2026-12-15", 100_00)).toBe(98);
    expect(computeDaysPastDue("2026-09-08", "2026-12-15", 0)).toBe(0);
  });

  it("classifies aging buckets using policy thresholds", () => {
    expect(classifyAgingBucket(0, 0, DEFAULT_COLLECTIONS_POLICY)).toBe("SETTLED");
    expect(classifyAgingBucket(0, 500_00, DEFAULT_COLLECTIONS_POLICY)).toBe("CURRENT");
    expect(classifyAgingBucket(30, 500_00, DEFAULT_COLLECTIONS_POLICY)).toBe("D1_30");
    expect(classifyAgingBucket(31, 500_00, DEFAULT_COLLECTIONS_POLICY)).toBe("D31_60");
    expect(classifyAgingBucket(90, 500_00, DEFAULT_COLLECTIONS_POLICY)).toBe("D61_90");
    expect(classifyAgingBucket(91, 500_00, DEFAULT_COLLECTIONS_POLICY)).toBe("D90_PLUS");
  });

  it("isolates verified payments, credit notes, and disputed lines in cents", () => {
    const evaluated = evaluateInvoice(
      {
        id: "inv-test",
        accountId: "acc-test",
        invoiceNumber: "INV-9001",
        issueDate: "2026-10-01",
        dueDate: "2026-11-04",
        invoiceAmountCents: 5_200_000,
        verifiedPaymentsCents: 1_000_000,
        creditNotesCents: 200_000,
        disputedAmountCents: 1_450_000,
        lineSummary: "POS Subscription",
      },
      "2026-12-15",
      DEFAULT_COLLECTIONS_POLICY
    );

    expect(evaluated.remainingBalanceCents).toBe(4_000_000);
    expect(evaluated.cappedDisputedCents).toBe(1_450_000);
    expect(evaluated.undisputedBalanceCents).toBe(2_550_000);
    expect(evaluated.dpd).toBe(41);
    expect(evaluated.bucket).toBe("D31_60");
    expect(evaluated.recommendedCadence).toBe("FIRM_REMINDER");
  });

  it("adds UTC days and formats USD cents cleanly", () => {
    expect(addUtcDays("2026-12-20", 15)).toBe("2027-01-04");
    expect(formatUsdCents(1_234_56)).toBe("$1,234.56");
  });
});
