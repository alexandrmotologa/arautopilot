import { ArInvoice, BankWire, WireAllocation } from "../storage/types";

export interface WireMatchResult {
  updatedInvoices: ArInvoice[];
  recordedWire: BankWire;
  totalAppliedCents: number;
  unappliedSurplusCents: number;
}

/**
 * Reconciles an incoming bank wire against a customer's open invoices.
 * Matches an explicit invoice reference first, then allocates any remaining
 * funds FIFO across open invoices sorted by earliest due date.
 */
export function applyBankWireToAccount(params: {
  wireId: string;
  accountId: string;
  wireReference: string;
  receivedDate: string;
  amountCents: number;
  targetInvoiceNumber?: string | null;
  note?: string;
  allInvoices: ArInvoice[];
}): WireMatchResult {
  if (!Number.isInteger(params.amountCents) || params.amountCents <= 0) {
    throw new Error("Wire amount must be a positive integer in cents.");
  }

  let remainingWire = params.amountCents;
  const allocations: WireAllocation[] = [];
  const invoiceMap = new Map(
    params.allInvoices.map((inv) => [inv.id, { ...inv }])
  );

  const openAccountInvoices = Array.from(invoiceMap.values())
    .filter((inv) => {
      if (inv.accountId !== params.accountId) return false;
      const balance = Math.max(
        0,
        inv.invoiceAmountCents - inv.verifiedPaymentsCents - inv.creditNotesCents
      );
      return balance > 0;
    })
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.invoiceNumber.localeCompare(b.invoiceNumber);
    });

  const normalizedTarget = params.targetInvoiceNumber?.trim().toUpperCase();
  if (normalizedTarget) {
    const exact = openAccountInvoices.find(
      (inv) => inv.invoiceNumber.trim().toUpperCase() === normalizedTarget
    );
    if (exact && remainingWire > 0) {
      const openBalance = Math.max(
        0,
        exact.invoiceAmountCents -
          exact.verifiedPaymentsCents -
          exact.creditNotesCents
      );
      const applyCents = Math.min(remainingWire, openBalance);
      if (applyCents > 0) {
        exact.verifiedPaymentsCents += applyCents;
        remainingWire -= applyCents;
        allocations.push({
          invoiceId: exact.id,
          invoiceNumber: exact.invoiceNumber,
          appliedCents: applyCents,
          matchRule: "EXACT_REFERENCE",
        });
      }
    }
  }

  for (const inv of openAccountInvoices) {
    if (remainingWire <= 0) break;
    const openBalance = Math.max(
      0,
      inv.invoiceAmountCents - inv.verifiedPaymentsCents - inv.creditNotesCents
    );
    if (openBalance <= 0) continue;

    const applyCents = Math.min(remainingWire, openBalance);
    inv.verifiedPaymentsCents += applyCents;
    remainingWire -= applyCents;
    allocations.push({
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber,
      appliedCents: applyCents,
      matchRule: "FIFO_DUE_DATE",
    });
  }

  const totalAppliedCents = params.amountCents - remainingWire;

  const recordedWire: BankWire = {
    id: params.wireId,
    accountId: params.accountId,
    wireReference: params.wireReference.trim(),
    receivedDate: params.receivedDate,
    amountCents: params.amountCents,
    targetInvoiceNumber: params.targetInvoiceNumber?.trim() || null,
    allocations,
    unappliedSurplusCents: remainingWire,
    note: params.note?.trim() ?? "",
  };

  return {
    updatedInvoices: params.allInvoices.map((orig) => invoiceMap.get(orig.id) ?? orig),
    recordedWire,
    totalAppliedCents,
    unappliedSurplusCents: remainingWire,
  };
}
