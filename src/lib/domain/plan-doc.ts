import { ArAccount, InstallmentPlan } from "../storage/types";
import { formatUsdCents } from "./aging";

export function renderInstallmentAgreementText(
  plan: InstallmentPlan,
  account: ArAccount | undefined,
  asOfDate: string
): string {
  const lines = [
    "ACCOUNTS RECEIVABLE PAYMENT PLAN AGREEMENT",
    "==========================================",
    `Agreement ID: ${plan.id}`,
    `Effective Date: ${asOfDate}`,
    `Customer: ${plan.companyName}`,
    `Billing Contact: ${account?.billingContact ?? "Accounts Payable"} (${account?.billingEmail ?? "billing@customer.com"})`,
    `Total Scheduled Balance: ${formatUsdCents(plan.targetBalanceCents)}`,
    `Down Payment Allocation: ${plan.downPaymentPercent}%`,
    `Tranche Cadence: Every ${plan.cadenceDays} calendar days`,
    `Finance Approval Status: ${plan.status}${plan.approvedBy ? ` (Approved by ${plan.approvedBy})` : ""}`,
    "",
    "PAYMENT SCHEDULE",
    "----------------",
    ...plan.tranches.map(
      (t) =>
        `Tranche ${t.index}: Due ${t.dueDate} | Amount ${formatUsdCents(t.amountCents)} | Status: ${t.paid ? "PAID" : "SCHEDULED"}`
    ),
    "",
    "TERMS AND REMITTANCE INSTRUCTIONS",
    "---------------------------------",
    "1. Customer commits to settle each tranche by ACH or Fedwire on or before the listed due date.",
    "2. Include the Agreement ID or invoice numbers in the bank wire remittance memo for automated FIFO matching.",
    "3. Automated dunning escalation remains paused while all tranches stay current.",
    "",
  ];
  return lines.join("\n");
}

export function renderInstallmentAgreementMarkdown(
  plan: InstallmentPlan,
  account: ArAccount | undefined,
  asOfDate: string
): string {
  const rows = plan.tranches
    .map(
      (t) =>
        `| Tranche ${t.index} | ${t.dueDate} | ${formatUsdCents(t.amountCents)} | ${t.paid ? "Paid" : "Scheduled"} |`
    )
    .join("\n");

  return `# Payment Plan Agreement: ${plan.companyName}

- **Agreement ID:** \`${plan.id}\`
- **Effective Date:** ${asOfDate}
- **Billing Contact:** ${account?.billingContact ?? "Accounts Payable"} (${account?.billingEmail ?? "billing@customer.com"})
- **Scheduled Balance:** ${formatUsdCents(plan.targetBalanceCents)}
- **Down Payment:** ${plan.downPaymentPercent}%
- **Approval Status:** ${plan.status}${plan.approvedBy ? ` (Approved by ${plan.approvedBy})` : ""}

## Tranche Schedule

| Tranche | Due Date | Amount | Status |
|---|---|---|---|
${rows}

## Remittance Terms

1. Remit each tranche via ACH or Fedwire on or before the due date above.
2. Reference \`${plan.id}\` in the bank wire memo to ensure automated FIFO invoice reconciliation.
3. Automated collection notices remain suspended while scheduled tranches remain current.
`;
}
