import { describe, expect, it } from "vitest";
import { applyBankWireToAccount } from "../src/lib/domain/wire-matcher";
import { ArInvoice } from "../src/lib/storage/types";

const sampleInvoices: ArInvoice[] = [
  {
    id: "inv-old",
    accountId: "acc-1",
    invoiceNumber: "INV-1001",
    issueDate: "2026-09-01",
    dueDate: "2026-10-01",
    invoiceAmountCents: 300_000,
    verifiedPaymentsCents: 0,
    creditNotesCents: 0,
    disputedAmountCents: 0,
    lineSummary: "Old invoice",
  },
  {
    id: "inv-new",
    accountId: "acc-1",
    invoiceNumber: "INV-1002",
    issueDate: "2026-10-15",
    dueDate: "2026-11-15",
    invoiceAmountCents: 200_000,
    verifiedPaymentsCents: 0,
    creditNotesCents: 0,
    disputedAmountCents: 0,
    lineSummary: "New invoice",
  },
];

describe("partial bank wire matcher", () => {
  it("matches exact invoice reference first and spills remaining wire FIFO", () => {
    const res = applyBankWireToAccount({
      wireId: "wire-1",
      accountId: "acc-1",
      wireReference: "FED-1122",
      receivedDate: "2026-12-15",
      amountCents: 250_000,
      targetInvoiceNumber: "INV-1002",
      allInvoices: sampleInvoices,
    });

    expect(res.totalAppliedCents).toBe(250_000);
    expect(res.unappliedSurplusCents).toBe(0);
    expect(res.recordedWire.allocations).toEqual([
      {
        invoiceId: "inv-new",
        invoiceNumber: "INV-1002",
        appliedCents: 200_000,
        matchRule: "EXACT_REFERENCE",
      },
      {
        invoiceId: "inv-old",
        invoiceNumber: "INV-1001",
        appliedCents: 50_000,
        matchRule: "FIFO_DUE_DATE",
      },
    ]);
  });

  it("allocates unreferenced wire FIFO and tracks overpayment surplus without negative balances", () => {
    const res = applyBankWireToAccount({
      wireId: "wire-2",
      accountId: "acc-1",
      wireReference: "ACH-9988",
      receivedDate: "2026-12-15",
      amountCents: 550_000,
      targetInvoiceNumber: null,
      allInvoices: sampleInvoices,
    });

    expect(res.totalAppliedCents).toBe(500_000);
    expect(res.unappliedSurplusCents).toBe(50_000);
    expect(res.updatedInvoices[0].verifiedPaymentsCents).toBe(300_000);
    expect(res.updatedInvoices[1].verifiedPaymentsCents).toBe(200_000);
  });
});
