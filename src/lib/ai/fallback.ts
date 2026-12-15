import { formatUsdCents } from "../domain/aging";
import { DUNNING_CADENCE_LABEL } from "../domain/labels";
import { EvaluatedAccountSummary } from "../domain/safety-hold";
import { DunningDraft } from "../storage/types";

export function buildDeterministicDunningDraft(
  summary: EvaluatedAccountSummary,
  asOfDate: string
): DunningDraft {
  const { account, invoices } = summary;
  const openInvoices = invoices.filter((i) => i.remainingBalanceCents > 0);
  const referencedInvoices = openInvoices.map((i) => i.invoiceNumber);
  const invoiceListText = openInvoices
    .map(
      (i) =>
        `${i.invoiceNumber} (Due ${i.dueDate}, ${i.dpd} DPD, Open ${formatUsdCents(
          i.remainingBalanceCents
        )}${
          i.cappedDisputedCents > 0
            ? `, Disputed ${formatUsdCents(i.cappedDisputedCents)}`
            : ""
        })`
    )
    .join("; ");

  const id = `draft-${Date.now().toString(36)}`;
  const generatedAt = new Date().toISOString();

  if (summary.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT") {
    const tickets =
      account.p1TicketRefs.length > 0
        ? account.p1TicketRefs.join(", ")
        : `${account.activeP1TicketCount} active P1 ticket(s)`;

    return {
      id,
      generatedAt,
      engine: "deterministic-collections-v1",
      mode: "deterministic",
      audience: "ACCOUNT_MANAGER_INTERNAL",
      cadence: summary.recommendedCadence,
      safetyHoldAtGeneration: summary.primarySafetyHold,
      subject: `Internal AM Alert: ${account.companyName} Dunning Paused (${tickets})`,
      body: [
        `Hi ${account.accountManager},`,
        "",
        `Automated customer collections for ${account.companyName} are paused under Safety Hold (HOLD_ACTIVE_P1_INCIDENT) as of ${asOfDate}.`,
        `Active support incident(s): ${tickets}.`,
        `Open receivables on hold: ${formatUsdCents(summary.openBalanceCents)} across ${invoiceListText}.`,
        "",
        "Recommended next step: Coordinate with engineering on incident closure, then confirm with Finance before releasing customer billing outreach.",
      ].join("\n"),
      requestedAmountCents: summary.openBalanceCents,
      referencedInvoices,
      releasedAt: null,
      releasedBy: null,
    };
  }

  if (summary.primarySafetyHold === "HOLD_BILLING_DISPUTE") {
    return {
      id,
      generatedAt,
      engine: "deterministic-collections-v1",
      mode: "deterministic",
      audience: "CUSTOMER_BILLING",
      cadence: summary.recommendedCadence,
      safetyHoldAtGeneration: summary.primarySafetyHold,
      subject: `Undisputed Balance Settlement Request: ${account.companyName} (${formatUsdCents(summary.undisputedBalanceCents)})`,
      body: [
        `Dear ${account.billingContact},`,
        "",
        `We are reviewing the disputed line item on ${account.companyName}'s account (${account.disputeSummary || "disputed charge under review"}).`,
        `While the disputed portion of ${formatUsdCents(summary.disputedBalanceCents)} remains on hold, we kindly request remittance of the undisputed balance of ${formatUsdCents(summary.undisputedBalanceCents)} across ${invoiceListText}.`,
        "",
        `Please send wire confirmation to Finance or contact ${account.accountManager} (${account.accountManagerEmail}) if you need a revised statement.`,
      ].join("\n"),
      requestedAmountCents: summary.undisputedBalanceCents,
      referencedInvoices,
      releasedAt: null,
      releasedBy: null,
    };
  }

  if (summary.primarySafetyHold === "CONTROLLER_SIGNOFF_REQUIRED") {
    return {
      id,
      generatedAt,
      engine: "deterministic-collections-v1",
      mode: "deterministic",
      audience: "CONTROLLER_ESCALATION",
      cadence: summary.recommendedCadence,
      safetyHoldAtGeneration: summary.primarySafetyHold,
      subject: `Controller Sign-Off Required: ${account.companyName} (${summary.maxDpd} DPD, ${formatUsdCents(summary.openBalanceCents)})`,
      body: [
        `Finance Controller Review Required for ${account.companyName}:`,
        "",
        `Max Days Past Due reached ${summary.maxDpd} days (${DUNNING_CADENCE_LABEL[summary.recommendedCadence]}).`,
        `Open balance: ${formatUsdCents(summary.openBalanceCents)} (${invoiceListText}).`,
        "",
        "Approve Controller Sign-Off in ARAutopilot or initiate a structured 2-to-4 tranche payment plan before releasing external escalation notice.",
      ].join("\n"),
      requestedAmountCents: summary.openBalanceCents,
      referencedInvoices,
      releasedAt: null,
      releasedBy: null,
    };
  }

  const toneNote =
    summary.primarySafetyHold === "SOFT_AM_HANDOFF"
      ? `In coordination with your Account Manager ${account.accountManager} regarding your active expansion review, `
      : "";

  const cadenceWord =
    summary.recommendedCadence === "PRE_DUE_COURTESY"
      ? "upcoming invoice due date"
      : `${summary.maxDpd}-day past due balance`;

  return {
    id,
    generatedAt,
    engine: "deterministic-collections-v1",
    mode: "deterministic",
    audience: "CUSTOMER_BILLING",
    cadence: summary.recommendedCadence,
    safetyHoldAtGeneration: summary.primarySafetyHold,
    subject: `${DUNNING_CADENCE_LABEL[summary.recommendedCadence]}: ${account.companyName} (${formatUsdCents(summary.requestableBalanceCents)})`,
    body: [
      `Dear ${account.billingContact},`,
      "",
      `${toneNote}this is a follow-up as of ${asOfDate} regarding ${account.companyName}'s ${cadenceWord} totaling ${formatUsdCents(summary.requestableBalanceCents)}.`,
      `Open items: ${invoiceListText}.`,
      "",
      "Please share remittance confirmation or let us know if you would like to structure a scheduled payment plan.",
    ].join("\n"),
    requestedAmountCents: summary.requestableBalanceCents,
    referencedInvoices,
    releasedAt: null,
    releasedBy: null,
  };
}
