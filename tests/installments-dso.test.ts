import { describe, expect, it } from "vitest";
import { createSeedState } from "../src/lib/data/seed";
import {
  calculateDsoDays,
  evaluateWorkspaceTreasury,
} from "../src/lib/domain/dso";
import { buildInstallmentTranches } from "../src/lib/domain/installments";

describe("installment tranches and DSO cashflow engine", () => {
  it("splits odd cent balances cleanly across 3 tranches with zero penny drift", () => {
    const tranches = buildInstallmentTranches({
      targetBalanceCents: 1_000_01,
      trancheCount: 3,
      downPaymentPercent: 0,
      cadenceDays: 15,
      startDate: "2026-12-20",
    });

    expect(tranches).toHaveLength(3);
    const total = tranches.reduce((sum, t) => sum + t.amountCents, 0);
    expect(total).toBe(1_000_01);
    expect(tranches[0].dueDate).toBe("2026-12-20");
    expect(tranches[1].dueDate).toBe("2027-01-04");
    expect(tranches[2].dueDate).toBe("2027-01-19");
  });

  it("handles zero trailing credit sales safely in DSO calculation", () => {
    expect(calculateDsoDays(500_000, 0)).toBe(0);
    expect(calculateDsoDays(0, 68_500_000)).toBe(0);
  });

  it("projects 30/60-day weighted inflows and DSO improvement on seed portfolio", () => {
    const state = createSeedState();
    const treasury = evaluateWorkspaceTreasury(state);

    expect(treasury.totalOpenArCents).toBeGreaterThan(0);
    expect(treasury.activeP1HoldCount).toBe(2);
    expect(treasury.activeDisputeHoldCount).toBe(1);
    expect(treasury.projected60dInflowCents).toBeGreaterThanOrEqual(
      treasury.projected30dInflowCents
    );
    expect(treasury.projected30dDsoDropDays).toBeGreaterThan(0);
    expect(treasury.projected60dDsoDropDays).toBeGreaterThanOrEqual(
      treasury.projected30dDsoDropDays
    );
    expect(treasury.runwayWindows).toHaveLength(4);
  });
});
