import { createSeedState } from "../data/seed";
import { evaluateInvoice, formatUsdCents } from "../domain/aging";
import { buildInstallmentTranches } from "../domain/installments";
import { evaluateAccountSafetyHold } from "../domain/safety-hold";
import { applyBankWireToAccount } from "../domain/wire-matcher";
import {
  ArAccount,
  ArInvoice,
  ArWorkspaceState,
  AuditEvent,
  CollectionsPolicy,
  DunningDraft,
  InstallmentPlan,
  OutboxMessage,
} from "./types";

function nowIso(): string {
  return new Date().toISOString();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export type WorkspaceMutation =
  | {
      type: "apply_wire";
      accountId: string;
      wireReference: string;
      receivedDate: string;
      amountCents: number;
      targetInvoiceNumber?: string | null;
      note?: string;
      actorName?: string;
    }
  | {
      type: "override_hold";
      accountId: string;
      reason: string;
      actorName: string;
    }
  | {
      type: "clear_override";
      accountId: string;
      actorName: string;
    }
  | {
      type: "controller_signoff";
      accountId: string;
      actorName: string;
      note: string;
    }
  | {
      type: "am_coapproval";
      accountId: string;
      actorName: string;
      note: string;
    }
  | {
      type: "update_account_flags";
      accountId: string;
      activeP1TicketCount: number;
      openLineItemDispute: boolean;
      disputeSummary?: string;
      actorName?: string;
    }
  | {
      type: "save_dunning_draft";
      accountId: string;
      draft: DunningDraft;
    }
  | {
      type: "release_dunning_notice";
      accountId: string;
      actorName: string;
    }
  | {
      type: "create_installment_plan";
      accountId: string;
      trancheCount: number;
      downPaymentPercent: number;
      cadenceDays: number;
      startDate: string;
      approveImmediately?: boolean;
      actorName?: string;
    }
  | {
      type: "approve_installment_plan";
      planId: string;
      actorName: string;
    }
  | {
      type: "mark_tranche_paid";
      planId: string;
      trancheIndex: number;
      actorName: string;
    }
  | {
      type: "ingest_csv_batch";
      accounts: ArAccount[];
      invoices: ArInvoice[];
      mode: "replace" | "append";
      trailing90DayCreditSalesCents?: number;
      actorName?: string;
    }
  | {
      type: "update_policy";
      policy: CollectionsPolicy;
      trailing90DayCreditSalesCents?: number;
      actorName?: string;
    }
  | {
      type: "update_outbox_status";
      outboxId: string;
      deliveryStatus: OutboxMessage["deliveryStatus"];
    }
  | {
      type: "reset_workspace";
    };

function prependAudit(
  state: ArWorkspaceState,
  event: Omit<AuditEvent, "id" | "timestamp">
): AuditEvent[] {
  const next: AuditEvent = {
    id: makeId("aud"),
    timestamp: nowIso(),
    ...event,
  };
  return [next, ...state.auditLog].slice(0, 80);
}

function prependOutbox(
  state: ArWorkspaceState,
  msg: Omit<OutboxMessage, "id" | "timestamp">
): OutboxMessage[] {
  const next: OutboxMessage = {
    id: makeId("out"),
    timestamp: nowIso(),
    ...msg,
  };
  return [next, ...state.outbox].slice(0, 50);
}

export function applyWorkspaceMutation(
  current: ArWorkspaceState,
  mutation: WorkspaceMutation
): ArWorkspaceState {
  if (mutation.type === "reset_workspace") {
    return createSeedState();
  }

  if (mutation.type === "apply_wire") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found for wire reconciliation.");

    const result = applyBankWireToAccount({
      wireId: makeId("wire"),
      accountId: mutation.accountId,
      wireReference: mutation.wireReference,
      receivedDate: mutation.receivedDate,
      amountCents: mutation.amountCents,
      targetInvoiceNumber: mutation.targetInvoiceNumber,
      note: mutation.note,
      allInvoices: current.invoices,
    });

    const accounts = current.accounts.map((a) =>
      a.id === mutation.accountId
        ? {
            ...a,
            unappliedCreditCents:
              a.unappliedCreditCents + result.unappliedSurplusCents,
            latestDunningDraft: null,
          }
        : a
    );

    const matchedList = result.recordedWire.allocations
      .map((x) => `${x.invoiceNumber} (${formatUsdCents(x.appliedCents)})`)
      .join(", ");

    return {
      ...current,
      accounts,
      invoices: result.updatedInvoices,
      wires: [result.recordedWire, ...current.wires],
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName: mutation.actorName?.trim() || "Finance Controller",
        action: "WIRE_RECONCILED",
        summary: `Reconciled ${result.recordedWire.wireReference} (${formatUsdCents(
          result.recordedWire.amountCents
        )}) for ${account.companyName}${matchedList ? `: ${matchedList}` : ""}.`,
      }),
    };
  }

  if (mutation.type === "override_hold") {
    const reason = mutation.reason.trim();
    if (reason.length < 8) {
      throw new Error("Override rationale must be at least 8 characters.");
    }
    const actorName = mutation.actorName.trim() || "Finance Controller";
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");

    const accounts = current.accounts.map((a) =>
      a.id === mutation.accountId
        ? {
            ...a,
            holdOverride: {
              overriddenBy: actorName,
              overriddenAt: nowIso(),
              reason,
              p1CountAtOverride: a.activeP1TicketCount,
              disputeActiveAtOverride: a.openLineItemDispute,
            },
            latestDunningDraft: null,
          }
        : a
    );

    return {
      ...current,
      accounts,
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: "SAFETY_HOLD_OVERRIDDEN",
        summary: `Overrode Safety Hold on ${account.companyName}. Reason: ${reason}`,
      }),
    };
  }

  if (mutation.type === "clear_override") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");
    const actorName = mutation.actorName.trim() || "Finance Controller";

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId
          ? { ...a, holdOverride: null, latestDunningDraft: null }
          : a
      ),
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: "SAFETY_HOLD_RESTORED",
        summary: `Restored automatic Safety Hold gating on ${account.companyName}.`,
      }),
    };
  }

  if (mutation.type === "controller_signoff") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");
    const actorName = mutation.actorName.trim() || "Finance Controller";
    const note = mutation.note.trim();
    if (note.length < 4) {
      throw new Error("Controller sign-off note is required.");
    }

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId
          ? {
              ...a,
              controllerSignoff: {
                signedBy: actorName,
                signedAt: nowIso(),
                note,
              },
            }
          : a
      ),
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: "CONTROLLER_SIGNOFF",
        summary: `Signed off 90+ DPD escalation gate for ${account.companyName}: ${note}`,
      }),
    };
  }

  if (mutation.type === "am_coapproval") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");
    const actorName = mutation.actorName.trim() || account.accountManager;
    const note = mutation.note.trim();
    if (note.length < 4) {
      throw new Error("Account Manager co-approval note is required.");
    }

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId
          ? {
              ...a,
              amCoapproval: {
                approvedBy: actorName,
                approvedAt: nowIso(),
                note,
              },
              latestDunningDraft: null,
            }
          : a
      ),
      auditLog: prependAudit(current, {
        actor: "ACCOUNT_MANAGER",
        actorName,
        action: "AM_COAPPROVAL_GRANTED",
        summary: `Account Manager co-approved collections tone for ${account.companyName}: ${note}`,
      }),
    };
  }

  if (mutation.type === "update_account_flags") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");
    const nextP1 = Math.max(0, Math.min(99, Math.round(mutation.activeP1TicketCount)));
    const clearingDispute = !mutation.openLineItemDispute;

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId
          ? {
              ...a,
              activeP1TicketCount: nextP1,
              p1TicketRefs:
                nextP1 > 0 && a.p1TicketRefs.length === 0
                  ? [`P1-${Math.floor(4600 + Math.random() * 300)}`]
                  : nextP1 === 0
                    ? []
                    : a.p1TicketRefs.slice(0, nextP1),
              openLineItemDispute: mutation.openLineItemDispute,
              disputeSummary: clearingDispute
                ? ""
                : mutation.disputeSummary !== undefined
                  ? mutation.disputeSummary
                  : a.disputeSummary,
              latestDunningDraft: null,
            }
          : a
      ),
      invoices: clearingDispute
        ? current.invoices.map((inv) =>
            inv.accountId === mutation.accountId
              ? { ...inv, disputedAmountCents: 0 }
              : inv
          )
        : current.invoices,
      auditLog: prependAudit(current, {
        actor: "ACCOUNT_MANAGER",
        actorName: mutation.actorName?.trim() || "Account Ops",
        action: "ACCOUNT_CONTEXT_UPDATED",
        summary: `Updated ${account.companyName} context: ${nextP1} P1 ticket(s), dispute=${mutation.openLineItemDispute ? "open" : "none"}.`,
      }),
    };
  }

  if (mutation.type === "save_dunning_draft") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId
          ? { ...a, latestDunningDraft: mutation.draft }
          : a
      ),
      auditLog: prependAudit(current, {
        actor: "AI_DRAFTER",
        actorName: mutation.draft.engine,
        action: "DUNNING_DRAFT_GENERATED",
        summary: `Drafted ${mutation.draft.audience === "ACCOUNT_MANAGER_INTERNAL" ? "internal AM P1 brief" : "customer notice"} for ${account.companyName} (${formatUsdCents(mutation.draft.requestedAmountCents)}).`,
      }),
    };
  }

  if (mutation.type === "release_dunning_notice") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");
    const evaluatedInvoices = current.invoices
      .filter((i) => i.accountId === account.id)
      .map((i) => evaluateInvoice(i, current.asOfDate, current.policy));
    const summary = evaluateAccountSafetyHold(
      account,
      evaluatedInvoices,
      current.policy
    );

    if (summary.effectiveGate === "NEEDS_CONTROLLER_SIGNOFF") {
      throw new Error(
        "Controller sign-off is required before releasing a 90+ DPD escalation notice."
      );
    }
    if (summary.effectiveGate === "NEEDS_AM_COAPPROVAL") {
      throw new Error(
        "Account Manager co-approval is required before releasing notice on an active expansion account."
      );
    }
    if (
      summary.effectiveGate === "BLOCKED_BY_HOLD" &&
      summary.primarySafetyHold !== "HOLD_ACTIVE_P1_INCIDENT"
    ) {
      throw new Error(
        "Entire open balance is under billing dispute hold. Resolve the dispute or override the hold first."
      );
    }

    const draft = account.latestDunningDraft;
    if (!draft) {
      throw new Error("Generate a tone-calibrated notice draft before releasing.");
    }
    if (draft.safetyHoldAtGeneration !== summary.primarySafetyHold) {
      throw new Error(
        "Account hold state changed since draft creation. Regenerate the notice draft first."
      );
    }

    const releasedAt = nowIso();
    const actorName = mutation.actorName.trim() || "Finance Controller";
    const isP1Internal =
      summary.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT";

    const outboxChannel: OutboxMessage["channel"] = isP1Internal
      ? "AM_HANDOFF"
      : "CUSTOMER_NOTICE";
    const recipient = isP1Internal
      ? account.accountManagerEmail
      : account.billingEmail;

    return {
      ...current,
      accounts: current.accounts.map((a) =>
        a.id === mutation.accountId && a.latestDunningDraft
          ? {
              ...a,
              latestDunningDraft: {
                ...a.latestDunningDraft,
                releasedAt,
                releasedBy: actorName,
              },
            }
          : a
      ),
      outbox: prependOutbox(current, {
        channel: outboxChannel,
        recipient,
        subject: draft.subject,
        bodyPreview: draft.body.slice(0, 320),
        payloadJson: {
          accountId: account.id,
          companyName: account.companyName,
          cadence: draft.cadence,
          safetyHold: summary.primarySafetyHold,
          requestedAmountCents: draft.requestedAmountCents,
          referencedInvoices: draft.referencedInvoices,
        },
        deliveryStatus: "queued",
        workflow: isP1Internal ? "p1-am-handoff" : "finance-notice-release",
      }),
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: isP1Internal ? "AM_HANDOFF_QUEUED" : "NOTICE_RELEASED_TO_OUTBOX",
        summary: isP1Internal
          ? `Routed internal P1 coordination brief for ${account.companyName} to ${account.accountManagerEmail}.`
          : `Queued customer notice for ${account.companyName} (${formatUsdCents(draft.requestedAmountCents)}) to ${account.billingEmail}.`,
      }),
    };
  }

  if (mutation.type === "create_installment_plan") {
    const account = current.accounts.find((a) => a.id === mutation.accountId);
    if (!account) throw new Error("Account not found.");

    const evaluatedInvoices = current.invoices
      .filter((i) => i.accountId === account.id)
      .map((i) => evaluateInvoice(i, current.asOfDate, current.policy));
    const summary = evaluateAccountSafetyHold(
      account,
      evaluatedInvoices,
      current.policy
    );

    const targetBalanceCents =
      summary.undisputedBalanceCents > 0
        ? summary.undisputedBalanceCents
        : summary.openBalanceCents;
    if (targetBalanceCents <= 0) {
      throw new Error("Cannot create an installment plan on a $0.00 balance.");
    }

    const tranches = buildInstallmentTranches({
      targetBalanceCents,
      trancheCount: mutation.trancheCount,
      downPaymentPercent: mutation.downPaymentPercent,
      cadenceDays: mutation.cadenceDays,
      startDate: mutation.startDate,
    });

    const actorName = mutation.actorName?.trim() || "Finance Controller";
    const approved = Boolean(mutation.approveImmediately);
    const plan: InstallmentPlan = {
      id: makeId("plan"),
      accountId: account.id,
      companyName: account.companyName,
      targetBalanceCents,
      downPaymentPercent: mutation.downPaymentPercent,
      cadenceDays: mutation.cadenceDays,
      startDate: mutation.startDate,
      tranches,
      status: approved ? "APPROVED" : "PROPOSED",
      approvedBy: approved ? actorName : null,
      approvedAt: approved ? nowIso() : null,
      createdAt: nowIso(),
    };

    const remainingPlans = current.installmentPlans.filter(
      (p) => p.accountId !== account.id
    );

    return {
      ...current,
      installmentPlans: [plan, ...remainingPlans],
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: approved ? "INSTALLMENT_APPROVED" : "INSTALLMENT_PROPOSED",
        summary: `${approved ? "Approved" : "Proposed"} ${tranches.length}-tranche plan (${formatUsdCents(targetBalanceCents)}) for ${account.companyName}.`,
      }),
    };
  }

  if (mutation.type === "approve_installment_plan") {
    const plan = current.installmentPlans.find((p) => p.id === mutation.planId);
    if (!plan) throw new Error("Installment plan not found.");
    const actorName = mutation.actorName.trim() || "Finance Controller";

    return {
      ...current,
      installmentPlans: current.installmentPlans.map((p) =>
        p.id === mutation.planId
          ? {
              ...p,
              status: "APPROVED",
              approvedBy: actorName,
              approvedAt: nowIso(),
            }
          : p
      ),
      outbox: prependOutbox(current, {
        channel: "SLACK_FINANCE",
        recipient: current.policy.webhookChannelLabel,
        subject: `Installment Schedule Approved: ${plan.companyName}`,
        bodyPreview: `${plan.tranches.length}-tranche recovery schedule (${formatUsdCents(plan.targetBalanceCents)}) approved by ${actorName}.`,
        payloadJson: {
          planId: plan.id,
          targetBalanceCents: plan.targetBalanceCents,
        },
        deliveryStatus: "queued",
        workflow: "installment-approval",
      }),
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName,
        action: "INSTALLMENT_APPROVED",
        summary: `Approved payment plan ${plan.id} for ${plan.companyName}.`,
      }),
    };
  }

  if (mutation.type === "mark_tranche_paid") {
    const plan = current.installmentPlans.find((p) => p.id === mutation.planId);
    if (!plan) throw new Error("Installment plan not found.");
    const tranche = plan.tranches.find((t) => t.index === mutation.trancheIndex);
    if (!tranche) throw new Error("Tranche not found.");
    if (tranche.paid) return current;

    const updatedPlans = current.installmentPlans.map((p) => {
      if (p.id !== mutation.planId) return p;
      const nextTranches = p.tranches.map((t) =>
        t.index === mutation.trancheIndex ? { ...t, paid: true } : t
      );
      const allPaid = nextTranches.every((t) => t.paid);
      return {
        ...p,
        tranches: nextTranches,
        status: allPaid ? ("COMPLETED" as const) : p.status,
      };
    });

    const wireRes = applyBankWireToAccount({
      wireId: makeId("wire"),
      accountId: plan.accountId,
      wireReference: `TRANCHE-${plan.id.slice(-4).toUpperCase()}-${tranche.index}`,
      receivedDate: current.asOfDate,
      amountCents: tranche.amountCents,
      note: `Settled installment tranche ${tranche.index} of ${plan.tranches.length}.`,
      allInvoices: current.invoices,
    });

    return {
      ...current,
      invoices: wireRes.updatedInvoices,
      wires: [wireRes.recordedWire, ...current.wires],
      installmentPlans: updatedPlans,
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName: mutation.actorName.trim() || "Finance Controller",
        action: "TRANCHE_SETTLED",
        summary: `Recorded payment of Tranche ${tranche.index} (${formatUsdCents(tranche.amountCents)}) for ${plan.companyName}.`,
      }),
    };
  }

  if (mutation.type === "ingest_csv_batch") {
    const accountById = new Map(current.accounts.map((a) => [a.id, a]));
    if (mutation.mode === "replace") {
      accountById.clear();
    }
    for (const acc of mutation.accounts) {
      const prev = accountById.get(acc.id);
      accountById.set(acc.id, prev ? { ...prev, ...acc } : acc);
    }

    const invoiceByKey = new Map<string, ArInvoice>();
    if (mutation.mode === "append") {
      for (const inv of current.invoices) {
        invoiceByKey.set(
          `${inv.accountId}::${inv.invoiceNumber.toUpperCase()}`,
          inv
        );
      }
    }
    for (const inv of mutation.invoices) {
      invoiceByKey.set(
        `${inv.accountId}::${inv.invoiceNumber.toUpperCase()}`,
        inv
      );
    }

    const nextAccounts = Array.from(accountById.values());
    const nextInvoices = Array.from(invoiceByKey.values());
    const nextTrailingSales =
      mutation.mode === "replace" &&
      mutation.trailing90DayCreditSalesCents &&
      mutation.trailing90DayCreditSalesCents > 0
        ? mutation.trailing90DayCreditSalesCents
        : current.trailing90DayCreditSalesCents;

    return {
      ...current,
      trailing90DayCreditSalesCents: nextTrailingSales,
      accounts: nextAccounts,
      invoices: nextInvoices,
      wires: mutation.mode === "replace" ? [] : current.wires,
      installmentPlans:
        mutation.mode === "replace" ? [] : current.installmentPlans,
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName: mutation.actorName?.trim() || "Finance Ops",
        action: "CSV_LEDGER_INGESTED",
        summary: `Ingested ${mutation.invoices.length} invoice(s) across ${mutation.accounts.length} account(s) (${mutation.mode}).`,
      }),
    };
  }

  if (mutation.type === "update_policy") {
    if (
      mutation.policy.d1MaxDays >= mutation.policy.d2MaxDays ||
      mutation.policy.d2MaxDays >= mutation.policy.d3MaxDays
    ) {
      throw new Error("Bucket thresholds must strictly satisfy d1Max < d2Max < d3Max.");
    }

    return {
      ...current,
      policy: mutation.policy,
      trailing90DayCreditSalesCents:
        mutation.trailing90DayCreditSalesCents &&
        mutation.trailing90DayCreditSalesCents > 0
          ? mutation.trailing90DayCreditSalesCents
          : current.trailing90DayCreditSalesCents,
      auditLog: prependAudit(current, {
        actor: "FINANCE_CONTROLLER",
        actorName: mutation.actorName?.trim() || "Finance Controller",
        action: "POLICY_UPDATED",
        summary: `Updated aging thresholds (${mutation.policy.d1MaxDays}/${mutation.policy.d2MaxDays}/${mutation.policy.d3MaxDays} DPD) and forecast weights.`,
      }),
    };
  }

  if (mutation.type === "update_outbox_status") {
    return {
      ...current,
      outbox: current.outbox.map((m) =>
        m.id === mutation.outboxId
          ? { ...m, deliveryStatus: mutation.deliveryStatus }
          : m
      ),
    };
  }

  return current;
}
