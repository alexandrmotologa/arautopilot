import { ArAccount, ArInvoice, RiskTier } from "../storage/types";
import { parseUtcDateMs } from "./aging";
import { EvaluatedAccountSummary } from "./safety-hold";

export const MAX_CSV_BYTES = 4 * 1024 * 1024;
export const MAX_CSV_ROWS = 2000;

/** RFC-4180 formula injection neutralization on exported cells. */
export function escapeCsvCell(raw: string | number | boolean): string {
  const str = String(raw ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current.trim());
      current = "";
    } else if (ch === "\n") {
      row.push(current.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      current = "";
    } else if (ch === "\r") {
      // Ignore CR; LF handles line break
    } else {
      current += ch;
    }
  }

  row.push(current.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function parseUsdToCents(raw: string, fieldLabel: string, lineNum: number): number {
  const cleaned = raw.replace(/[$,\s]/g, "");
  if (!cleaned) return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`Row ${lineNum}: invalid non-negative amount for '${fieldLabel}' ('${raw}').`);
  }
  return Math.round(num * 100);
}

function normalizeRiskTier(raw: string): RiskTier {
  const upper = raw.trim().toUpperCase();
  if (upper === "LOW" || upper === "MEDIUM" || upper === "HIGH" || upper === "STRATEGIC") {
    return upper;
  }
  return "MEDIUM";
}

export interface ParsedLedgerBatch {
  accounts: ArAccount[];
  invoices: ArInvoice[];
  suggestedTrailing90DaySalesCents: number;
}

export function parseArLedgerCsv(csvText: string): ParsedLedgerBatch {
  const byteSize = new TextEncoder().encode(csvText).byteLength;
  if (byteSize > MAX_CSV_BYTES) {
    throw new Error("CSV upload exceeds the 4 MB maximum file size.");
  }

  const rows = parseCsvLines(csvText);
  if (rows.length < 2) {
    throw new Error("CSV file must include a header row and at least one invoice row.");
  }
  if (rows.length - 1 > MAX_CSV_ROWS) {
    throw new Error(`CSV upload exceeds ${MAX_CSV_ROWS} invoice rows.`);
  }

  const headers = rows[0].map((h) =>
    h.toLowerCase().replace(/[^a-z0-9]+/g, "_")
  );
  const col = (aliases: string[]): number => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const companyIdx = col(["company_name", "company", "customer", "account_name"]);
  const invoiceNumIdx = col(["invoice_number", "invoice_id", "invoice"]);
  const dueDateIdx = col(["due_date", "due"]);
  const amountIdx = col(["invoice_amount_usd", "invoice_amount", "amount", "total"]);

  if (companyIdx === -1 || invoiceNumIdx === -1 || dueDateIdx === -1 || amountIdx === -1) {
    throw new Error(
      "Missing required CSV columns: company_name, invoice_number, due_date, invoice_amount_usd."
    );
  }

  const issueDateIdx = col(["issue_date", "issued_at"]);
  const paidIdx = col(["verified_payments_usd", "paid_usd", "paid", "payments"]);
  const creditIdx = col(["credit_notes_usd", "credits_usd", "credit_notes"]);
  const disputedIdx = col(["disputed_amount_usd", "disputed_usd", "disputed"]);
  const p1Idx = col(["active_p1_tickets", "p1_tickets", "p1_count"]);
  const expansionIdx = col(["active_expansion_usd", "expansion_usd", "renewal_usd"]);
  const riskIdx = col(["risk_tier", "tier"]);
  const industryIdx = col(["industry", "segment"]);
  const billingEmailIdx = col(["billing_email", "email"]);
  const amIdx = col(["account_manager", "am_name"]);
  const amEmailIdx = col(["account_manager_email", "am_email"]);
  const summaryIdx = col(["line_summary", "description", "notes"]);

  const accountMap = new Map<string, ArAccount>();
  const invoiceMap = new Map<string, ArInvoice>();
  let totalBatchInvoiceAmountCents = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const lineNum = i + 1;
    const companyName = (r[companyIdx] ?? "").trim();
    const invoiceNumber = (r[invoiceNumIdx] ?? "").trim();
    const dueDate = (r[dueDateIdx] ?? "").trim();

    if (!companyName || !invoiceNumber || !dueDate) {
      throw new Error(`Row ${lineNum}: company_name, invoice_number, and due_date are required.`);
    }

    parseUtcDateMs(dueDate);
    const issueDateRaw = issueDateIdx !== -1 ? (r[issueDateIdx] ?? "").trim() : "";
    const issueDate = issueDateRaw || dueDate;
    parseUtcDateMs(issueDate);

    const invoiceAmountCents = parseUsdToCents(r[amountIdx] ?? "", "invoice_amount_usd", lineNum);
    const verifiedPaymentsCents =
      paidIdx !== -1 ? parseUsdToCents(r[paidIdx] ?? "", "verified_payments_usd", lineNum) : 0;
    const creditNotesCents =
      creditIdx !== -1 ? parseUsdToCents(r[creditIdx] ?? "", "credit_notes_usd", lineNum) : 0;
    const disputedAmountCents =
      disputedIdx !== -1 ? parseUsdToCents(r[disputedIdx] ?? "", "disputed_amount_usd", lineNum) : 0;
    const activeExpansionCents =
      expansionIdx !== -1
        ? parseUsdToCents(r[expansionIdx] ?? "", "active_expansion_usd", lineNum)
        : 0;
    const p1CountRaw = p1Idx !== -1 ? Number((r[p1Idx] ?? "0").trim() || "0") : 0;
    const activeP1TicketCount = Number.isInteger(p1CountRaw) && p1CountRaw >= 0 ? p1CountRaw : 0;

    const accountSlug = companyName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);
    const accountId = `acc-${accountSlug || i}`;

    if (!accountMap.has(accountId)) {
      accountMap.set(accountId, {
        id: accountId,
        companyName,
        industry: (industryIdx !== -1 ? r[industryIdx] : "") || "B2B SaaS",
        billingContact: "Accounts Payable",
        billingEmail:
          (billingEmailIdx !== -1 ? r[billingEmailIdx] : "") ||
          `ap@${accountSlug || "customer"}.com`,
        accountManager: (amIdx !== -1 ? r[amIdx] : "") || "Maya Lin",
        accountManagerEmail:
          (amEmailIdx !== -1 ? r[amEmailIdx] : "") || "maya.lin@arautopilot.io",
        riskTier: riskIdx !== -1 ? normalizeRiskTier(r[riskIdx] ?? "") : "MEDIUM",
        activeP1TicketCount,
        p1TicketRefs: activeP1TicketCount > 0 ? [`P1-CSV-${i}`] : [],
        openLineItemDispute: disputedAmountCents > 0,
        disputeSummary:
          disputedAmountCents > 0 ? "Line-item billing dispute flagged in CSV upload." : "",
        activeRenewalOrExpansionCents: activeExpansionCents,
        unappliedCreditCents: 0,
        holdOverride: null,
        controllerSignoff: null,
        amCoapproval: null,
        latestDunningDraft: null,
      });
    } else {
      const existing = accountMap.get(accountId)!;
      existing.activeP1TicketCount = Math.max(existing.activeP1TicketCount, activeP1TicketCount);
      if (disputedAmountCents > 0) existing.openLineItemDispute = true;
      existing.activeRenewalOrExpansionCents = Math.max(
        existing.activeRenewalOrExpansionCents,
        activeExpansionCents
      );
    }

    const invoiceSlug = invoiceNumber
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32);
    const deterministicId = `inv-${accountSlug || "acct"}-${invoiceSlug || i}`;
    const dedupKey = `${accountId}::${invoiceNumber.toUpperCase()}`;

    if (!invoiceMap.has(dedupKey)) {
      totalBatchInvoiceAmountCents += invoiceAmountCents;
    }

    invoiceMap.set(dedupKey, {
      id: deterministicId,
      accountId,
      invoiceNumber,
      issueDate,
      dueDate,
      invoiceAmountCents,
      verifiedPaymentsCents,
      creditNotesCents,
      disputedAmountCents,
      lineSummary: (summaryIdx !== -1 ? r[summaryIdx] : "") || "Contract invoice",
    });
  }

  return {
    accounts: Array.from(accountMap.values()),
    invoices: Array.from(invoiceMap.values()),
    suggestedTrailing90DaySalesCents: Math.max(
      totalBatchInvoiceAmountCents * 2,
      10_000_00
    ),
  };
}

export function exportReconciledAgingCsv(
  summaries: EvaluatedAccountSummary[],
  asOfDate: string
): string {
  const header = [
    "as_of_date",
    "company_name",
    "risk_tier",
    "invoice_number",
    "due_date",
    "dpd",
    "aging_bucket",
    "invoice_amount_usd",
    "verified_payments_usd",
    "credit_notes_usd",
    "remaining_balance_usd",
    "disputed_amount_usd",
    "undisputed_balance_usd",
    "safety_hold",
    "effective_gate",
    "recommended_cadence",
  ].join(",");

  const lines: string[] = [header];
  for (const s of summaries) {
    for (const inv of s.invoices) {
      lines.push(
        [
          escapeCsvCell(asOfDate),
          escapeCsvCell(s.account.companyName),
          escapeCsvCell(s.account.riskTier),
          escapeCsvCell(inv.invoiceNumber),
          escapeCsvCell(inv.dueDate),
          escapeCsvCell(inv.dpd),
          escapeCsvCell(inv.bucket),
          escapeCsvCell((inv.invoiceAmountCents / 100).toFixed(2)),
          escapeCsvCell((inv.verifiedPaymentsCents / 100).toFixed(2)),
          escapeCsvCell((inv.creditNotesCents / 100).toFixed(2)),
          escapeCsvCell((inv.remainingBalanceCents / 100).toFixed(2)),
          escapeCsvCell((inv.cappedDisputedCents / 100).toFixed(2)),
          escapeCsvCell((inv.undisputedBalanceCents / 100).toFixed(2)),
          escapeCsvCell(s.primarySafetyHold),
          escapeCsvCell(s.effectiveGate),
          escapeCsvCell(inv.recommendedCadence),
        ].join(",")
      );
    }
  }

  return lines.join("\n");
}
