import { createSeedState } from "../data/seed";
import { applyWorkspaceMutation, WorkspaceMutation } from "./local-store";
import {
  ArAccount,
  ArInvoice,
  ArWorkspaceState,
  ArWorkspaceStateSchema,
  AuditEvent,
  BankWire,
  CollectionsPolicy,
  InstallmentPlan,
  OutboxMessage,
} from "./types";

export interface SupabaseServerConfig {
  url: string;
  apiKey: string;
  serverSecret: string;
}

export function getSupabaseConfig(): SupabaseServerConfig | null {
  const url = process.env.SUPABASE_URL?.trim();
  const apiKey = process.env.SUPABASE_API_KEY?.trim();
  const serverSecret = process.env.ARAUTOPILOT_SERVER_DB_SECRET?.trim();
  if (!url || !apiKey || !serverSecret) return null;
  return { url: url.replace(/\/$/, ""), apiKey, serverSecret };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function sanitizeWorkspaceId(raw?: string | null): string {
  const clean = (raw ?? "default")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 32);
  return clean || "default";
}

export async function sbFetch<T = unknown>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    throw new Error("Supabase server configuration is not available.");
  }

  const headers = new Headers(init.headers);
  headers.set("apikey", cfg.apiKey);
  headers.set("Authorization", `Bearer ${cfg.apiKey}`);
  headers.set("x-arautopilot-server-secret", cfg.serverSecret);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${cfg.url}/rest/v1/${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Supabase REST ${res.status}: ${errText.slice(0, 200)}`);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}

interface WorkspaceRow {
  id: string;
  version: number;
  as_of_date: string;
  trailing_90d_credit_sales_cents: number | string;
  policy: CollectionsPolicy;
}

interface AccountRow {
  workspace_id: string;
  id: string;
  company_name: string;
  industry: string;
  billing_contact: string;
  billing_email: string;
  account_manager: string;
  account_manager_email: string;
  risk_tier: ArAccount["riskTier"];
  active_p1_ticket_count: number;
  p1_ticket_refs: string[];
  open_line_item_dispute: boolean;
  dispute_summary: string;
  active_renewal_or_expansion_cents: number | string;
  unapplied_credit_cents: number | string;
  hold_override: ArAccount["holdOverride"];
  controller_signoff: ArAccount["controllerSignoff"];
  am_coapproval: ArAccount["amCoapproval"];
  latest_dunning_draft: ArAccount["latestDunningDraft"];
  sort_order: number;
}

interface InvoiceRow {
  workspace_id: string;
  id: string;
  account_id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  invoice_amount_cents: number | string;
  verified_payments_cents: number | string;
  credit_notes_cents: number | string;
  disputed_amount_cents: number | string;
  line_summary: string;
  sort_order: number;
}

interface WireRow {
  workspace_id: string;
  id: string;
  account_id: string;
  wire_reference: string;
  received_date: string;
  amount_cents: number | string;
  target_invoice_number: string | null;
  allocations: BankWire["allocations"];
  unapplied_surplus_cents: number | string;
  note: string;
}

interface InstallmentRow {
  workspace_id: string;
  id: string;
  account_id: string;
  company_name: string;
  target_balance_cents: number | string;
  down_payment_percent: number;
  cadence_days: number;
  start_date: string;
  tranches: InstallmentPlan["tranches"];
  status: InstallmentPlan["status"];
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
}

interface AuditRow {
  workspace_id: string;
  id: string;
  timestamp: string;
  actor: AuditEvent["actor"];
  actor_name: string;
  action: string;
  summary: string;
}

interface OutboxRow {
  workspace_id: string;
  id: string;
  timestamp: string;
  channel: OutboxMessage["channel"];
  recipient: string;
  subject: string;
  body_preview: string;
  payload_json: Record<string, unknown>;
  delivery_status: OutboxMessage["deliveryStatus"];
  workflow: string;
}

function toAccountRow(
  workspaceId: string,
  acc: ArAccount,
  sortOrder: number
): AccountRow {
  return {
    workspace_id: workspaceId,
    id: acc.id,
    company_name: acc.companyName,
    industry: acc.industry,
    billing_contact: acc.billingContact,
    billing_email: acc.billingEmail,
    account_manager: acc.accountManager,
    account_manager_email: acc.accountManagerEmail,
    risk_tier: acc.riskTier,
    active_p1_ticket_count: acc.activeP1TicketCount,
    p1_ticket_refs: acc.p1TicketRefs,
    open_line_item_dispute: acc.openLineItemDispute,
    dispute_summary: acc.disputeSummary,
    active_renewal_or_expansion_cents: acc.activeRenewalOrExpansionCents,
    unapplied_credit_cents: acc.unappliedCreditCents,
    hold_override: acc.holdOverride,
    controller_signoff: acc.controllerSignoff,
    am_coapproval: acc.amCoapproval,
    latest_dunning_draft: acc.latestDunningDraft,
    sort_order: sortOrder,
  };
}

function fromAccountRow(row: AccountRow): ArAccount {
  return {
    id: row.id,
    companyName: row.company_name,
    industry: row.industry,
    billingContact: row.billing_contact,
    billingEmail: row.billing_email,
    accountManager: row.account_manager,
    accountManagerEmail: row.account_manager_email,
    riskTier: row.risk_tier,
    activeP1TicketCount: Number(row.active_p1_ticket_count),
    p1TicketRefs: row.p1_ticket_refs ?? [],
    openLineItemDispute: Boolean(row.open_line_item_dispute),
    disputeSummary: row.dispute_summary ?? "",
    activeRenewalOrExpansionCents: Number(row.active_renewal_or_expansion_cents),
    unappliedCreditCents: Number(row.unapplied_credit_cents),
    holdOverride: row.hold_override ?? null,
    controllerSignoff: row.controller_signoff ?? null,
    amCoapproval: row.am_coapproval ?? null,
    latestDunningDraft: row.latest_dunning_draft ?? null,
  };
}

function toInvoiceRow(
  workspaceId: string,
  inv: ArInvoice,
  sortOrder: number
): InvoiceRow {
  return {
    workspace_id: workspaceId,
    id: inv.id,
    account_id: inv.accountId,
    invoice_number: inv.invoiceNumber,
    issue_date: inv.issueDate,
    due_date: inv.dueDate,
    invoice_amount_cents: inv.invoiceAmountCents,
    verified_payments_cents: inv.verifiedPaymentsCents,
    credit_notes_cents: inv.creditNotesCents,
    disputed_amount_cents: inv.disputedAmountCents,
    line_summary: inv.lineSummary,
    sort_order: sortOrder,
  };
}

function fromInvoiceRow(row: InvoiceRow): ArInvoice {
  return {
    id: row.id,
    accountId: row.account_id,
    invoiceNumber: row.invoice_number,
    issueDate: row.issue_date,
    dueDate: row.due_date,
    invoiceAmountCents: Number(row.invoice_amount_cents),
    verifiedPaymentsCents: Number(row.verified_payments_cents),
    creditNotesCents: Number(row.credit_notes_cents),
    disputedAmountCents: Number(row.disputed_amount_cents),
    lineSummary: row.line_summary ?? "",
  };
}

function toWireRow(workspaceId: string, wire: BankWire): WireRow {
  return {
    workspace_id: workspaceId,
    id: wire.id,
    account_id: wire.accountId,
    wire_reference: wire.wireReference,
    received_date: wire.receivedDate,
    amount_cents: wire.amountCents,
    target_invoice_number: wire.targetInvoiceNumber,
    allocations: wire.allocations,
    unapplied_surplus_cents: wire.unappliedSurplusCents,
    note: wire.note,
  };
}

function fromWireRow(row: WireRow): BankWire {
  return {
    id: row.id,
    accountId: row.account_id,
    wireReference: row.wire_reference,
    receivedDate: row.received_date,
    amountCents: Number(row.amount_cents),
    targetInvoiceNumber: row.target_invoice_number,
    allocations: row.allocations ?? [],
    unappliedSurplusCents: Number(row.unapplied_surplus_cents),
    note: row.note ?? "",
  };
}

function toInstallmentRow(
  workspaceId: string,
  plan: InstallmentPlan
): InstallmentRow {
  return {
    workspace_id: workspaceId,
    id: plan.id,
    account_id: plan.accountId,
    company_name: plan.companyName,
    target_balance_cents: plan.targetBalanceCents,
    down_payment_percent: plan.downPaymentPercent,
    cadence_days: plan.cadenceDays,
    start_date: plan.startDate,
    tranches: plan.tranches,
    status: plan.status,
    approved_by: plan.approvedBy,
    approved_at: plan.approvedAt,
    created_at: plan.createdAt,
  };
}

function fromInstallmentRow(row: InstallmentRow): InstallmentPlan {
  return {
    id: row.id,
    accountId: row.account_id,
    companyName: row.company_name,
    targetBalanceCents: Number(row.target_balance_cents),
    downPaymentPercent: Number(row.down_payment_percent),
    cadenceDays: Number(row.cadence_days),
    startDate: row.start_date,
    tranches: row.tranches ?? [],
    status: row.status,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
  };
}

function toAuditRow(workspaceId: string, ev: AuditEvent): AuditRow {
  return {
    workspace_id: workspaceId,
    id: ev.id,
    timestamp: ev.timestamp,
    actor: ev.actor,
    actor_name: ev.actorName,
    action: ev.action,
    summary: ev.summary,
  };
}

function fromAuditRow(row: AuditRow): AuditEvent {
  return {
    id: row.id,
    timestamp: row.timestamp,
    actor: row.actor,
    actorName: row.actor_name,
    action: row.action,
    summary: row.summary,
  };
}

function toOutboxRow(workspaceId: string, msg: OutboxMessage): OutboxRow {
  return {
    workspace_id: workspaceId,
    id: msg.id,
    timestamp: msg.timestamp,
    channel: msg.channel,
    recipient: msg.recipient,
    subject: msg.subject,
    body_preview: msg.bodyPreview,
    payload_json: msg.payloadJson,
    delivery_status: msg.deliveryStatus,
    workflow: msg.workflow,
  };
}

function fromOutboxRow(row: OutboxRow): OutboxMessage {
  return {
    id: row.id,
    timestamp: row.timestamp,
    channel: row.channel,
    recipient: row.recipient,
    subject: row.subject,
    bodyPreview: row.body_preview,
    payloadJson: row.payload_json ?? {},
    deliveryStatus: row.delivery_status,
    workflow: row.workflow,
  };
}

async function replaceWorkspaceData(
  workspaceId: string,
  state: ArWorkspaceState
): Promise<void> {
  await sbFetch("arautopilot_workspaces?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      id: workspaceId,
      version: state.version,
      as_of_date: state.asOfDate,
      trailing_90d_credit_sales_cents: state.trailing90DayCreditSalesCents,
      policy: state.policy,
      updated_at: new Date().toISOString(),
    }),
  });

  await Promise.all([
    sbFetch(`arautopilot_accounts?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(`arautopilot_invoices?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(`arautopilot_wires?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
    sbFetch(
      `arautopilot_installments?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" }
    ),
    sbFetch(
      `arautopilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}`,
      { method: "DELETE" }
    ),
    sbFetch(`arautopilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}`, {
      method: "DELETE",
    }),
  ]);

  if (state.accounts.length > 0) {
    await sbFetch("arautopilot_accounts", {
      method: "POST",
      body: JSON.stringify(
        state.accounts.map((a, idx) => toAccountRow(workspaceId, a, idx))
      ),
    });
  }
  if (state.invoices.length > 0) {
    await sbFetch("arautopilot_invoices", {
      method: "POST",
      body: JSON.stringify(
        state.invoices.map((inv, idx) => toInvoiceRow(workspaceId, inv, idx))
      ),
    });
  }
  if (state.wires.length > 0) {
    await sbFetch("arautopilot_wires", {
      method: "POST",
      body: JSON.stringify(state.wires.map((w) => toWireRow(workspaceId, w))),
    });
  }
  if (state.installmentPlans.length > 0) {
    await sbFetch("arautopilot_installments", {
      method: "POST",
      body: JSON.stringify(
        state.installmentPlans.map((p) => toInstallmentRow(workspaceId, p))
      ),
    });
  }
  if (state.auditLog.length > 0) {
    await sbFetch("arautopilot_audit_log", {
      method: "POST",
      body: JSON.stringify(state.auditLog.map((a) => toAuditRow(workspaceId, a))),
    });
  }
  if (state.outbox.length > 0) {
    await sbFetch("arautopilot_outbox", {
      method: "POST",
      body: JSON.stringify(state.outbox.map((m) => toOutboxRow(workspaceId, m))),
    });
  }
}

export async function loadWorkspaceFromSupabase(
  rawWorkspaceId?: string | null
): Promise<ArWorkspaceState> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  const wsRows = await sbFetch<WorkspaceRow[]>(
    `arautopilot_workspaces?id=eq.${encodeURIComponent(workspaceId)}&select=*`
  );

  if (!wsRows || wsRows.length === 0) {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return seeded;
  }

  const ws = wsRows[0];
  const [acctRows, invRows, wireRows, planRows, auditRows, outboxRows] =
    await Promise.all([
      sbFetch<AccountRow[]>(
        `arautopilot_accounts?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=sort_order.asc`
      ),
      sbFetch<InvoiceRow[]>(
        `arautopilot_invoices?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=sort_order.asc`
      ),
      sbFetch<WireRow[]>(
        `arautopilot_wires?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=received_date.desc`
      ),
      sbFetch<InstallmentRow[]>(
        `arautopilot_installments?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=created_at.desc`
      ),
      sbFetch<AuditRow[]>(
        `arautopilot_audit_log?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=timestamp.desc&limit=80`
      ),
      sbFetch<OutboxRow[]>(
        `arautopilot_outbox?workspace_id=eq.${encodeURIComponent(workspaceId)}&order=timestamp.desc&limit=50`
      ),
    ]);

  const assembled: ArWorkspaceState = {
    version: ws.version,
    asOfDate: ws.as_of_date,
    trailing90DayCreditSalesCents: Number(ws.trailing_90d_credit_sales_cents),
    policy: ws.policy,
    accounts: acctRows.map(fromAccountRow),
    invoices: invRows.map(fromInvoiceRow),
    wires: wireRows.map(fromWireRow),
    installmentPlans: planRows.map(fromInstallmentRow),
    auditLog: auditRows.map(fromAuditRow),
    outbox: outboxRows.map(fromOutboxRow),
  };

  const validated = ArWorkspaceStateSchema.safeParse(assembled);
  if (!validated.success) {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return seeded;
  }

  return validated.data;
}

export async function mutateWorkspaceInSupabase(
  rawWorkspaceId: string | undefined,
  mutation: WorkspaceMutation
): Promise<ArWorkspaceState> {
  const workspaceId = sanitizeWorkspaceId(rawWorkspaceId);
  if (mutation.type === "reset_workspace") {
    const seeded = createSeedState();
    await replaceWorkspaceData(workspaceId, seeded);
    return seeded;
  }

  const current = await loadWorkspaceFromSupabase(workspaceId);
  const nextState = applyWorkspaceMutation(current, mutation);
  await replaceWorkspaceData(workspaceId, nextState);
  return nextState;
}
