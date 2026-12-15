import { describe, expect, it } from "vitest";
import {
  escapeCsvCell,
  exportReconciledAgingCsv,
  parseArLedgerCsv,
} from "../src/lib/domain/csv";
import { createSeedState } from "../src/lib/data/seed";
import { verifyDunningDraftGrounding } from "../src/lib/ai/client";
import { evaluateWorkspaceTreasury } from "../src/lib/domain/dso";
import { assertSafeOutboundUrl } from "../src/lib/utils/security";

describe("CSV ingestion, formula escaping, and anti-SSRF guardrails", () => {
  it("neutralizes spreadsheet formula prefixes in exported CSV cells", () => {
    expect(escapeCsvCell("=CMD|'/C calc'!A0")).toBe("'=CMD|'/C calc'!A0");
    expect(escapeCsvCell("+1234")).toBe("'+1234");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");

    const state = createSeedState();
    const summary = evaluateWorkspaceTreasury(state);
    const csv = exportReconciledAgingCsv(summary.accountSummaries, state.asOfDate);
    expect(csv.split("\n").length).toBeGreaterThan(5);
  });

  it("parses valid AR ledger CSV uploads and rejects missing columns", () => {
    const csv = [
      "company_name,invoice_number,due_date,invoice_amount_usd,verified_payments_usd,active_p1_tickets",
      "Acme Robotics,INV-771,2026-11-10,15000.50,2500.00,1",
    ].join("\n");

    const parsed = parseArLedgerCsv(csv);
    expect(parsed.accounts).toHaveLength(1);
    expect(parsed.accounts[0].activeP1TicketCount).toBe(1);
    expect(parsed.invoices[0].invoiceAmountCents).toBe(1_500_050);
    expect(parsed.invoices[0].verifiedPaymentsCents).toBe(250_000);

    expect(() => parseArLedgerCsv("company_name,amount\nTest,100")).toThrow(
      /Missing required CSV columns/
    );
  });

  it("blocks private, loopback, and non-HTTPS webhook targets", async () => {
    await expect(
      assertSafeOutboundUrl("http://hooks.slack.com/services/T00/B00/X00", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/HTTPS/);

    await expect(
      assertSafeOutboundUrl("https://127.0.0.1/webhook", { skipDnsLookup: true })
    ).rejects.toThrow(/private or loopback/);

    await expect(
      assertSafeOutboundUrl("https://metadata.google.internal/computeMetadata/v1/", {
        skipDnsLookup: true,
      })
    ).rejects.toThrow(/Blocked internal/);

    const ok = await assertSafeOutboundUrl(
      "https://hooks.slack.com/services/T00/B00/X00",
      { skipDnsLookup: true }
    );
    expect(ok.hostname).toBe("hooks.slack.com");
  });

  it("rejects hallucinated invoice references in LLM dunning output", () => {
    const state = createSeedState();
    const summary = evaluateWorkspaceTreasury(state).accountSummaries.find(
      (s) => s.account.id === "acc-northstar"
    )!;

    expect(() =>
      verifyDunningDraftGrounding(
        "Follow-up on INV-99999",
        "Please pay INV-99999 for Northstar Logistics Cloud.",
        summary
      )
    ).toThrow(/unrecognized invoice/);

    expect(() =>
      verifyDunningDraftGrounding(
        "Internal AM Alert: Northstar Logistics Cloud (P1-4418)",
        "Marcus Vance, customer dunning is paused for INV-2026-1041 while P1-4418 is active.",
        summary
      )
    ).not.toThrow();
  });
});
