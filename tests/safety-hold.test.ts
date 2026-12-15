import { describe, expect, it } from "vitest";
import { createSeedState } from "../src/lib/data/seed";
import { evaluateInvoice } from "../src/lib/domain/aging";
import { evaluateAccountSafetyHold } from "../src/lib/domain/safety-hold";

describe("context-aware safety-hold engine", () => {
  it("forces HOLD_ACTIVE_P1_INCIDENT when P1 tickets exist and routes to internal AM", () => {
    const state = createSeedState();
    const northstar = state.accounts.find((a) => a.id === "acc-northstar")!;
    const invs = state.invoices
      .filter((i) => i.accountId === northstar.id)
      .map((i) => evaluateInvoice(i, state.asOfDate, state.policy));

    const summary = evaluateAccountSafetyHold(northstar, invs, state.policy);
    expect(summary.primarySafetyHold).toBe("HOLD_ACTIVE_P1_INCIDENT");
    expect(summary.effectiveGate).toBe("BLOCKED_BY_HOLD");
    expect(summary.releaseAudience).toBe("ACCOUNT_MANAGER_INTERNAL");
  });

  it("re-engages safety hold if P1 ticket count rises after an override", () => {
    const state = createSeedState();
    const northstar = {
      ...state.accounts.find((a) => a.id === "acc-northstar")!,
      activeP1TicketCount: 3,
      holdOverride: {
        overriddenBy: "Controller",
        overriddenAt: "2026-12-14T10:00:00.000Z",
        reason: "Cleared after hotfix deployed on cluster",
        p1CountAtOverride: 2,
        disputeActiveAtOverride: false,
      },
    };
    const invs = state.invoices
      .filter((i) => i.accountId === northstar.id)
      .map((i) => evaluateInvoice(i, state.asOfDate, state.policy));

    const summary = evaluateAccountSafetyHold(northstar, invs, state.policy);
    expect(summary.overrideInvalidatedByNewP1).toBe(true);
    expect(summary.isOverrideActive).toBe(false);
    expect(summary.primarySafetyHold).toBe("HOLD_ACTIVE_P1_INCIDENT");
  });

  it("isolates disputed vs undisputed balance on HOLD_BILLING_DISPUTE", () => {
    const state = createSeedState();
    const vanguard = state.accounts.find((a) => a.id === "acc-vanguard")!;
    const invs = state.invoices
      .filter((i) => i.accountId === vanguard.id)
      .map((i) => evaluateInvoice(i, state.asOfDate, state.policy));

    const summary = evaluateAccountSafetyHold(vanguard, invs, state.policy);
    expect(summary.primarySafetyHold).toBe("HOLD_BILLING_DISPUTE");
    expect(summary.effectiveGate).toBe("PARTIAL_UNDISPUTED_ONLY");
    expect(summary.openBalanceCents).toBe(4_200_000);
    expect(summary.disputedBalanceCents).toBe(1_450_000);
    expect(summary.undisputedBalanceCents).toBe(2_750_000);
    expect(summary.requestableBalanceCents).toBe(2_750_000);
  });

  it("re-engages safety hold when a new billing dispute opens after override", () => {
    const state = createSeedState();
    const cobalt = {
      ...state.accounts.find((a) => a.id === "acc-cobalt")!,
      openLineItemDispute: true,
      holdOverride: {
        overriddenBy: "Controller",
        overriddenAt: "2026-12-14T10:00:00.000Z",
        reason: "Cleared earlier P1 outage flag",
        p1CountAtOverride: 0,
        disputeActiveAtOverride: false,
      },
    };
    const invs = state.invoices
      .filter((i) => i.accountId === cobalt.id)
      .map((i) => evaluateInvoice(i, state.asOfDate, state.policy));

    const summary = evaluateAccountSafetyHold(cobalt, invs, state.policy);
    expect(summary.overrideInvalidatedByNewDispute).toBe(true);
    expect(summary.isOverrideActive).toBe(false);
    expect(summary.primarySafetyHold).toBe("HOLD_BILLING_DISPUTE");
  });

  it("requires explicit Controller sign-off on 90+ DPD legal escalation", () => {
    const state = createSeedState();
    const boreal = state.accounts.find((a) => a.id === "acc-boreal")!;
    const invs = state.invoices
      .filter((i) => i.accountId === boreal.id)
      .map((i) => evaluateInvoice(i, state.asOfDate, state.policy));

    const summary = evaluateAccountSafetyHold(boreal, invs, state.policy);
    expect(summary.recommendedCadence).toBe("LEGAL_ESCALATION");
    expect(summary.primarySafetyHold).toBe("CONTROLLER_SIGNOFF_REQUIRED");
    expect(summary.effectiveGate).toBe("NEEDS_CONTROLLER_SIGNOFF");
  });
});
