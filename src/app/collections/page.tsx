"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Send,
  ShieldAlert,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import {
  AgingBucketBadge,
  GateBadge,
  SafetyHoldBadge,
} from "@/components/shared/HitlBadge";
import { formatUsdCents } from "@/lib/domain/aging";
import { parseArLedgerCsv } from "@/lib/domain/csv";
import { DUNNING_CADENCE_LABEL } from "@/lib/domain/labels";
import { EvaluatedAccountSummary } from "@/lib/domain/safety-hold";
import { useWorkspace } from "@/lib/storage/store";

type FilterMode = "ALL" | "HOLDS" | "READY" | "SIGNOFF";

const SAMPLE_CSV = [
  "company_name,invoice_number,issue_date,due_date,invoice_amount_usd,verified_payments_usd,credit_notes_usd,disputed_amount_usd,active_p1_tickets,active_expansion_usd,risk_tier",
  "Harbor Cloud Labs,INV-8810,2026-10-10,2026-11-09,32000.00,5000.00,0,0,1,0,STRATEGIC",
  "Strata Logistics,INV-8814,2026-10-01,2026-10-31,18500.00,0,0,4500.00,0,0,MEDIUM",
  "Summit BioSystems,INV-8821,2026-11-15,2026-12-05,14200.00,0,0,0,0,0,LOW",
].join("\n");

function CollectionsWorkbench() {
  const searchParams = useSearchParams();
  const {
    workspace,
    treasury,
    runMutation,
    generateDunningDraft,
    busyLabel,
    pushToast,
  } = useWorkspace();

  const [filter, setFilter] = useState<FilterMode>("ALL");
  const [manualAccountId, setManualAccountId] = useState<string | null>(null);
  const [csvMode, setCsvMode] = useState<"append" | "replace">("append");

  // Bank wire form state
  const [wireRef, setWireRef] = useState("FEDWIRE-99412");
  const [wireAmountUsd, setWireAmountUsd] = useState("12500.00");
  const [wireInvoiceTarget, setWireInvoiceTarget] = useState("");
  const [wireNote, setWireNote] = useState("Partial ACH settlement");

  // Override / Sign-off modal state
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideActor, setOverrideActor] = useState("A. Motologa (Controller)");
  const [overrideReason, setOverrideReason] = useState("");
  const [signoffNote, setSignoffNote] = useState(
    "Verified 90+ DPD demand schedule with legal counsel."
  );
  const [amApprovalNote, setAmApprovalNote] = useState(
    "Confirmed timing with Account Executive regarding active expansion."
  );

  const filteredAccounts = useMemo(() => {
    return treasury.accountSummaries.filter((s) => {
      if (filter === "HOLDS") {
        return (
          s.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT" ||
          s.primarySafetyHold === "HOLD_BILLING_DISPUTE"
        );
      }
      if (filter === "READY") {
        return s.effectiveGate === "READY_TO_RELEASE";
      }
      if (filter === "SIGNOFF") {
        return (
          s.effectiveGate === "NEEDS_CONTROLLER_SIGNOFF" ||
          s.effectiveGate === "NEEDS_AM_COAPPROVAL"
        );
      }
      return true;
    });
  }, [treasury.accountSummaries, filter]);

  const queryAccountId = searchParams.get("account");
  const candidateId = manualAccountId ?? queryAccountId;
  const selectedAccountId =
    candidateId &&
    treasury.accountSummaries.some((s) => s.account.id === candidateId)
      ? candidateId
      : treasury.accountSummaries[0]?.account.id ?? "";

  useEffect(() => {
    if (!overrideModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOverrideModalOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [overrideModalOpen]);

  const selected: EvaluatedAccountSummary | undefined =
    treasury.accountSummaries.find((s) => s.account.id === selectedAccountId) ??
    treasury.accountSummaries[0];

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      pushToast("error", "CSV file exceeds the 4 MB limit.");
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseArLedgerCsv(text);
      await runMutation(
        {
          type: "ingest_csv_batch",
          accounts: parsed.accounts,
          invoices: parsed.invoices,
          mode: csvMode,
          trailing90DayCreditSalesCents: parsed.suggestedTrailing90DaySalesCents,
          actorName: "Finance Ops",
        },
        `Ingested ${parsed.invoices.length} invoices`
      );
      if (parsed.accounts[0]) {
        setManualAccountId(parsed.accounts[0].id);
      }
    } catch (err) {
      pushToast(
        "error",
        err instanceof Error ? err.message : "Failed to parse CSV."
      );
    }
  };

  const handleWireSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const amountNum = Number(wireAmountUsd.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      pushToast("error", "Enter a valid positive wire amount in USD.");
      return;
    }
    const amountCents = Math.round(amountNum * 100);
    await runMutation(
      {
        type: "apply_wire",
        accountId: selected.account.id,
        wireReference: wireRef.trim() || `WIRE-${Date.now().toString().slice(-5)}`,
        receivedDate: workspace.asOfDate,
        amountCents,
        targetInvoiceNumber: wireInvoiceTarget.trim() || null,
        note: wireNote.trim(),
        actorName: "Treasury Ops",
      },
      "Reconciled bank wire"
    );
  };

  const accountWires = selected
    ? workspace.wires.filter((w) => w.accountId === selected.account.id)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
            Collections Ledger &amp; Partial Wire Matcher
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Reconcile partial wires, isolate disputed lines, enforce P1 holds, and approve dunning releases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="CSV import mode"
            value={csvMode}
            onChange={(e) => setCsvMode(e.target.value as "append" | "replace")}
            className="rounded-md border border-[#78716C] bg-[#FFFFFF] px-2.5 py-2 text-xs font-medium text-[#1C1917]"
          >
            <option value="append">Append CSV Rows</option>
            <option value="replace">Replace Ledger</option>
          </select>

          <label className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0 cursor-pointer">
            <FileUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Upload AR CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleCsvUpload(e)}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={Boolean(busyLabel)}
            onClick={() => {
              const parsed = parseArLedgerCsv(SAMPLE_CSV);
              void runMutation(
                {
                  type: "ingest_csv_batch",
                  accounts: parsed.accounts,
                  invoices: parsed.invoices,
                  mode: "append",
                  trailing90DayCreditSalesCents: parsed.suggestedTrailing90DaySalesCents,
                  actorName: "Demo Intake",
                },
                "Loaded 3 sample CSV accounts"
              );
            }}
            className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Load Sample Batch
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: "ALL", label: "All Accounts" },
            { id: "HOLDS", label: "Active Safety Holds" },
            { id: "SIGNOFF", label: "Sign-Off Required" },
            { id: "READY", label: "Ready to Release" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`rounded-md border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              filter === tab.id
                ? "border-[#047857] bg-[#047857] text-[#FFFFFF]"
                : "border-[#E7E5E4] bg-[#FFFFFF] text-[#57534E] hover:bg-[#F5F2EA] hover:text-[#1C1917]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <section
          aria-label="Customer accounts"
          className="lg:col-span-5 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-4 min-w-0"
        >
          <div className="flex items-center justify-between border-b border-[#E7E5E4] pb-2.5">
            <h2 className="font-display text-sm font-bold text-[#1C1917]">
              Customer Receivables ({filteredAccounts.length})
            </h2>
            <span className="font-mono-tabular text-xs text-[#57534E]">
              As of {workspace.asOfDate}
            </span>
          </div>

          <ul className="mt-3 space-y-2">
            {filteredAccounts.map((item) => {
              const active = selected?.account.id === item.account.id;
              return (
                <li key={item.account.id}>
                  <button
                    type="button"
                    onClick={() => setManualAccountId(item.account.id)}
                    className={`w-full text-left rounded-lg border p-3 transition-colors cursor-pointer ${
                      active
                        ? "border-[#047857] bg-[#ECFDF5]/60"
                        : "border-[#E7E5E4] bg-[#FCFBF7] hover:bg-[#F5F2EA]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-[#1C1917] truncate">
                          {item.account.companyName}
                        </p>
                        <p className="mt-0.5 text-xs text-[#57534E]">
                          {item.invoices.length} invoice(s) &bull; {item.maxDpd} max DPD
                        </p>
                      </div>
                      <span className="font-mono-tabular text-sm font-bold text-[#1C1917] shrink-0">
                        {formatUsdCents(item.openBalanceCents)}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <SafetyHoldBadge
                        hold={item.primarySafetyHold}
                        overridden={item.isOverrideActive}
                      />
                      <AgingBucketBadge bucket={item.worstBucket} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {selected && (
          <section
            aria-label="Account triage workbench"
            className="lg:col-span-7 space-y-5 min-w-0"
          >
            <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E7E5E4] pb-4">
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-extrabold text-[#1C1917]">
                    {selected.account.companyName}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#57534E]">
                    {selected.account.industry} &bull; Billing: {selected.account.billingContact} ({selected.account.billingEmail}) &bull; AM: {selected.account.accountManager}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <SafetyHoldBadge
                    hold={selected.primarySafetyHold}
                    overridden={selected.isOverrideActive}
                  />
                  <GateBadge gate={selected.effectiveGate} />
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
                  <p className="text-xs text-[#57534E]">Open Balance</p>
                  <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#1C1917]">
                    {formatUsdCents(selected.openBalanceCents)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
                  <p className="text-xs text-[#57534E]">Undisputed Requestable</p>
                  <p className="mt-0.5 font-mono-tabular text-lg font-bold text-[#047857]">
                    {formatUsdCents(selected.requestableBalanceCents)}
                  </p>
                </div>
                <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3">
                  <p className="text-xs text-[#57534E]">Cadence &amp; Expansion</p>
                  <p className="mt-0.5 text-sm font-semibold text-[#1C1917]">
                    {DUNNING_CADENCE_LABEL[selected.recommendedCadence]}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#57534E]">
                    Expansion: {formatUsdCents(selected.account.activeRenewalOrExpansionCents)}
                  </p>
                </div>
              </div>

              {selected.account.unappliedCreditCents > 0 && (
                <div className="mt-3 rounded-lg border border-[#047857]/30 bg-[#ECFDF5] px-3 py-2 text-xs text-[#065F46]">
                  Unapplied Wire Credit Surplus:{" "}
                  <strong className="font-mono-tabular">
                    {formatUsdCents(selected.account.unappliedCreditCents)}
                  </strong>
                </div>
              )}

              {(selected.overrideInvalidatedByNewP1 ||
                selected.overrideInvalidatedByNewDispute) && (
                <div className="mt-3 rounded-lg border border-[#CA8A04]/45 bg-[#FEF3C7] px-3 py-2 text-xs text-[#854D0E]">
                  {selected.overrideInvalidatedByNewP1
                    ? "Prior hold override expired automatically because active P1 ticket count increased."
                    : "Prior hold override expired automatically because a billing dispute became active."}
                </div>
              )}

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E7E5E4] text-[#57534E]">
                      <th className="py-2 pr-3 font-semibold">Invoice</th>
                      <th className="py-2 pr-3 font-semibold">Due Date</th>
                      <th className="py-2 pr-3 font-semibold">DPD</th>
                      <th className="py-2 pr-3 font-semibold">Original</th>
                      <th className="py-2 pr-3 font-semibold">Paid / Credit</th>
                      <th className="py-2 font-semibold">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E5E4]">
                    {selected.invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-[#1C1917]">
                          {inv.invoiceNumber}
                          {inv.cappedDisputedCents > 0 && (
                            <span className="ml-1.5 rounded bg-[#FFEDD5] px-1.5 py-0.5 text-[10px] font-sans font-medium text-[#9A3412]">
                              {formatUsdCents(inv.cappedDisputedCents)} disputed
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-[#57534E]">
                          {inv.dueDate}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular">
                          <AgingBucketBadge bucket={inv.bucket} />
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular">
                          {formatUsdCents(inv.invoiceAmountCents)}
                        </td>
                        <td className="py-2.5 pr-3 font-mono-tabular text-[#047857]">
                          {formatUsdCents(
                            inv.verifiedPaymentsCents + inv.creditNotesCents
                          )}
                        </td>
                        <td className="py-2.5 font-mono-tabular font-bold text-[#1C1917]">
                          {formatUsdCents(inv.remainingBalanceCents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7E5E4] pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => {
                      const nextP1 =
                        selected.account.activeP1TicketCount > 0 ? 0 : 1;
                      void runMutation(
                        {
                          type: "update_account_flags",
                          accountId: selected.account.id,
                          activeP1TicketCount: nextP1,
                          openLineItemDispute: selected.account.openLineItemDispute,
                          actorName: "Support Sync",
                        },
                        nextP1 > 0 ? "Flagged active P1 ticket" : "Cleared P1 ticket"
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-[#CA8A04] shrink-0" strokeWidth={1.75} />
                    <span>
                      {selected.account.activeP1TicketCount > 0
                        ? "Resolve P1 Outage"
                        : "Flag P1 Ticket"}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(busyLabel)}
                    onClick={() => {
                      const nextDispute = !(
                        selected.account.openLineItemDispute ||
                        selected.disputedBalanceCents > 0
                      );
                      void runMutation(
                        {
                          type: "update_account_flags",
                          accountId: selected.account.id,
                          activeP1TicketCount: selected.account.activeP1TicketCount,
                          openLineItemDispute: nextDispute,
                          disputeSummary: nextDispute
                            ? "Line-item dispute flagged for Finance review."
                            : "",
                          actorName: "Finance Ops",
                        },
                        nextDispute
                          ? "Flagged billing dispute"
                          : "Resolved billing dispute"
                      );
                    }}
                    className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {selected.account.openLineItemDispute ||
                    selected.disputedBalanceCents > 0
                      ? "Resolve Dispute"
                      : "Flag Dispute"}
                  </button>

                  {selected.primarySafetyHold !== "CLEAR_FOR_CADENCE" &&
                    selected.primarySafetyHold !== "CONTROLLER_SIGNOFF_REQUIRED" && (
                      <button
                        type="button"
                        disabled={Boolean(busyLabel)}
                        onClick={() => setOverrideModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#CA8A04]/50 bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#854D0E] hover:bg-[#FDE68A] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Override Hold</span>
                      </button>
                    )}

                  {selected.isOverrideActive && (
                    <button
                      type="button"
                      disabled={Boolean(busyLabel)}
                      onClick={() =>
                        void runMutation(
                          {
                            type: "clear_override",
                            accountId: selected.account.id,
                            actorName: "Finance Controller",
                          },
                          "Restored safety hold"
                        )
                      }
                      className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Restore Auto Hold
                    </button>
                  )}
                </div>

                <Link
                  href={`/forecast?account=${encodeURIComponent(selected.account.id)}`}
                  className="rounded-md border border-[#047857]/35 bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#065F46] hover:bg-[#D1FAE5] whitespace-nowrap shrink-0"
                >
                  Create Installment Plan
                </Link>
              </div>

              {selected.effectiveGate === "NEEDS_AM_COAPPROVAL" && (
                <div className="mt-4 rounded-lg border border-[#CA8A04]/45 bg-[#FEF9C3]/70 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-[#854D0E]">
                    Active Expansion Account: Account Manager Co-Approval Required
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Account manager co-approval note"
                      value={amApprovalNote}
                      onChange={(e) => setAmApprovalNote(e.target.value)}
                      className="flex-1 min-w-[200px] rounded-md border border-[#78716C] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#1C1917]"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyLabel)}
                      onClick={() =>
                        void runMutation(
                          {
                            type: "am_coapproval",
                            accountId: selected.account.id,
                            actorName: selected.account.accountManager,
                            note: amApprovalNote,
                          },
                          "Recorded AM co-approval"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#854D0E] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#713F12] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Record AM Co-Approval</span>
                    </button>
                  </div>
                </div>
              )}

              {selected.effectiveGate === "NEEDS_CONTROLLER_SIGNOFF" && (
                <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEE2E2]/60 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-[#991B1B]">
                    90+ DPD Legal Escalation Gate: Controller Sign-Off Required
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      aria-label="Controller sign-off note"
                      value={signoffNote}
                      onChange={(e) => setSignoffNote(e.target.value)}
                      className="flex-1 min-w-[200px] rounded-md border border-[#78716C] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#1C1917]"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyLabel)}
                      onClick={() =>
                        void runMutation(
                          {
                            type: "controller_signoff",
                            accountId: selected.account.id,
                            actorName: overrideActor,
                            note: signoffNote,
                          },
                          "Recorded Controller sign-off"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#991B1B] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#7F1D1D] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Approve 90+ Sign-Off</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5">
              <div className="flex items-center gap-2 border-b border-[#E7E5E4] pb-3">
                <Wallet className="h-4 w-4 text-[#047857] shrink-0" strokeWidth={1.75} />
                <h3 className="font-display text-base font-bold text-[#1C1917]">
                  Partial Bank Wire Matcher
                </h3>
              </div>

              <form
                onSubmit={(e) => void handleWireSubmit(e)}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
              >
                <div>
                  <label
                    htmlFor="wire-ref"
                    className="block text-xs font-semibold text-[#1C1917]"
                  >
                    Bank Wire Reference
                  </label>
                  <input
                    id="wire-ref"
                    type="text"
                    required
                    value={wireRef}
                    onChange={(e) => setWireRef(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-xs font-mono-tabular text-[#1C1917]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wire-amount"
                    className="block text-xs font-semibold text-[#1C1917]"
                  >
                    Amount Received (USD)
                  </label>
                  <input
                    id="wire-amount"
                    type="text"
                    required
                    value={wireAmountUsd}
                    onChange={(e) => setWireAmountUsd(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-xs font-mono-tabular text-[#1C1917]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wire-invoice-target"
                    className="block text-xs font-semibold text-[#1C1917]"
                  >
                    Target Invoice (Blank = Auto FIFO)
                  </label>
                  <input
                    id="wire-invoice-target"
                    type="text"
                    value={wireInvoiceTarget}
                    onChange={(e) => setWireInvoiceTarget(e.target.value)}
                    placeholder="e.g. INV-2026-1041"
                    className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-xs font-mono-tabular text-[#1C1917]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="wire-note"
                    className="block text-xs font-semibold text-[#1C1917]"
                  >
                    Remittance Memo
                  </label>
                  <input
                    id="wire-note"
                    type="text"
                    value={wireNote}
                    onChange={(e) => setWireNote(e.target.value)}
                    className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-xs text-[#1C1917]"
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={Boolean(busyLabel) || selected.openBalanceCents <= 0}
                    className="rounded-md bg-[#047857] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reconcile Wire
                  </button>
                </div>
              </form>

              {accountWires.length > 0 && (
                <ul className="mt-4 space-y-2 border-t border-[#E7E5E4] pt-3">
                  {accountWires.map((w) => (
                    <li
                      key={w.id}
                      className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono-tabular font-semibold text-[#1C1917]">
                          {w.wireReference} ({w.receivedDate})
                        </span>
                        <span className="font-mono-tabular font-bold text-[#047857]">
                          {formatUsdCents(w.amountCents)}
                        </span>
                      </div>
                      <p className="mt-1 text-[#57534E]">
                        Matched:{" "}
                        {w.allocations
                          .map(
                            (a) =>
                              `${a.invoiceNumber} (${formatUsdCents(a.appliedCents)}, ${a.matchRule})`
                          )
                          .join("; ") || "Unapplied surplus"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E5E4] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#047857] shrink-0" strokeWidth={1.75} />
                  <h3 className="font-display text-base font-bold text-[#1C1917]">
                    Tone-Safe Collections Notice Gate
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyLabel) || selected.openBalanceCents <= 0}
                    onClick={() => void generateDunningDraft(selected.account.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#047857] shrink-0" strokeWidth={1.75} />
                    <span>Draft Notice</span>
                  </button>

                  {selected.account.latestDunningDraft && (
                    <button
                      type="button"
                      disabled={
                        Boolean(busyLabel) ||
                        selected.effectiveGate === "NEEDS_CONTROLLER_SIGNOFF" ||
                        selected.effectiveGate === "NEEDS_AM_COAPPROVAL" ||
                        (selected.effectiveGate === "BLOCKED_BY_HOLD" &&
                          selected.primarySafetyHold !== "HOLD_ACTIVE_P1_INCIDENT") ||
                        selected.account.latestDunningDraft.safetyHoldAtGeneration !==
                          selected.primarySafetyHold
                      }
                      onClick={() =>
                        void runMutation(
                          {
                            type: "release_dunning_notice",
                            accountId: selected.account.id,
                            actorName: overrideActor,
                          },
                          "Queued notice in Outbox"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>
                        {selected.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT"
                          ? "Send AM Alert"
                          : selected.effectiveGate === "PARTIAL_UNDISPUTED_ONLY"
                            ? "Release Undisputed Ask"
                            : "Release to Outbox"}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {selected.account.latestDunningDraft ? (
                <div className="mt-4 space-y-2.5 rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-tabular font-semibold text-[#047857]">
                      Engine: {selected.account.latestDunningDraft.engine}
                    </span>
                    <span className="font-mono-tabular text-[#57534E]">
                      Audience: {selected.account.latestDunningDraft.audience}
                    </span>
                  </div>
                  <p className="font-display text-sm font-bold text-[#1C1917]">
                    {selected.account.latestDunningDraft.subject}
                  </p>
                  <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#1C1917]">
                    {selected.account.latestDunningDraft.body}
                  </pre>
                  {selected.account.latestDunningDraft.releasedAt && (
                    <p className="font-mono-tabular text-[11px] text-[#065F46]">
                      Released by {selected.account.latestDunningDraft.releasedBy} at{" "}
                      {selected.account.latestDunningDraft.releasedAt.slice(0, 19)} UTC
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-4 text-xs text-[#57534E]">
                  Generate a notice draft to preview exact context-aware wording before releasing to the Outbox.
                </p>
              )}
            </div>
          </section>
        )}
      </div>

      {overrideModalOpen && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOverrideModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#E7E5E4] pb-3">
              <h2
                id="override-modal-title"
                className="font-display text-base font-bold text-[#1C1917]"
              >
                Override Safety Hold
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setOverrideModalOpen(false)}
                className="rounded p-1 text-[#57534E] hover:bg-[#F5F2EA] cursor-pointer"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <form
              className="mt-4 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void runMutation(
                  {
                    type: "override_hold",
                    accountId: selected.account.id,
                    actorName: overrideActor,
                    reason: overrideReason,
                  },
                  "Recorded hold override"
                );
                setOverrideReason("");
                setOverrideModalOpen(false);
              }}
            >
              <div>
                <label
                  htmlFor="override-actor"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Approving Controller
                </label>
                <input
                  id="override-actor"
                  type="text"
                  required
                  value={overrideActor}
                  onChange={(e) => setOverrideActor(e.target.value)}
                  className="mt-1 w-full rounded-md border border-[#D6D3D1] bg-[#FCFBF7] px-3 py-2 text-xs text-[#1C1917]"
                />
              </div>
              <div>
                <label
                  htmlFor="override-reason"
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  Audit Rationale (min 8 characters)
                </label>
                <textarea
                  id="override-reason"
                  rows={3}
                  required
                  minLength={8}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Engineering confirmed P1-4418 mitigated and customer approved billing outreach..."
                  className="mt-1 w-full rounded-md border border-[#D6D3D1] bg-[#FCFBF7] px-3 py-2 text-xs text-[#1C1917]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideModalOpen(false)}
                  className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#854D0E] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#713F12] cursor-pointer"
                >
                  Confirm Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CollectionsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-96 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] animate-pulse" />
      }
    >
      <CollectionsWorkbench />
    </Suspense>
  );
}
