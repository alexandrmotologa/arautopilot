"use client";

import React, { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Download, Printer } from "lucide-react";
import { PrintableDoc } from "@/components/shared/PrintableDoc";
import { WeightedRunwayChart } from "@/components/shared/WeightedRunwayChart";
import { addUtcDays, formatUsdCents } from "@/lib/domain/aging";
import { buildInstallmentTranches } from "@/lib/domain/installments";
import {
  renderInstallmentAgreementMarkdown,
  renderInstallmentAgreementText,
} from "@/lib/domain/plan-doc";
import { useWorkspace } from "@/lib/storage/store";
import { triggerBrowserDownload } from "@/lib/utils/download";

function InstallmentForecastWorkbench() {
  const searchParams = useSearchParams();
  const { workspace, treasury, runMutation, busyLabel, pushToast } =
    useWorkspace();

  const eligibleAccounts = useMemo(
    () => treasury.accountSummaries.filter((s) => s.openBalanceCents > 0),
    [treasury.accountSummaries]
  );

  const [manualAccountId, setManualAccountId] = useState<string | null>(null);
  const [trancheCount, setTrancheCount] = useState<number>(3);
  const [downPaymentPercent, setDownPaymentPercent] = useState<number>(20);
  const [cadenceDays, setCadenceDays] = useState<number>(15);
  const [startDate, setStartDate] = useState<string>(
    addUtcDays(workspace.asOfDate, 5)
  );
  const [actorName, setActorName] = useState("A. Motologa (Controller)");

  const queryAcc = searchParams.get("account");
  const candidateId = manualAccountId ?? queryAcc;
  const selectedAccountId =
    candidateId && eligibleAccounts.some((s) => s.account.id === candidateId)
      ? candidateId
      : eligibleAccounts.find((s) => s.account.id === "acc-kestrel")?.account.id ??
        eligibleAccounts[0]?.account.id ??
        "";

  const selectedSummary = eligibleAccounts.find(
    (s) => s.account.id === selectedAccountId
  );

  const targetBalanceCents = selectedSummary
    ? selectedSummary.undisputedBalanceCents > 0
      ? selectedSummary.undisputedBalanceCents
      : selectedSummary.openBalanceCents
    : 0;

  const previewTranches = useMemo(() => {
    if (targetBalanceCents <= 0) return [];
    try {
      return buildInstallmentTranches({
        targetBalanceCents,
        trancheCount,
        downPaymentPercent,
        cadenceDays,
        startDate,
      });
    } catch {
      return [];
    }
  }, [
    targetBalanceCents,
    trancheCount,
    downPaymentPercent,
    cadenceDays,
    startDate,
  ]);

  const activePlan = workspace.installmentPlans[0];
  const activePlanAccount = activePlan
    ? workspace.accounts.find((a) => a.id === activePlan.accountId)
    : undefined;

  const handleSavePlan = async (approveImmediately: boolean) => {
    if (!selectedSummary || targetBalanceCents <= 0) {
      pushToast("error", "Select an account with an open balance.");
      return;
    }
    await runMutation(
      {
        type: "create_installment_plan",
        accountId: selectedSummary.account.id,
        trancheCount,
        downPaymentPercent,
        cadenceDays,
        startDate,
        approveImmediately,
        actorName,
      },
      approveImmediately
        ? "Approved installment schedule"
        : "Saved installment proposal"
    );
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
            Installment Planner &amp; 30/60-Day DSO Simulator
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Structure 2-to-4 tranche schedules, measure real-time DSO reduction, and export printable agreements.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#E7E5E4] bg-[#FFFFFF] px-3.5 py-2 text-xs">
          <span className="text-[#57534E]">Current DSO:</span>
          <strong className="font-mono-tabular text-[#1C1917]">
            {treasury.currentDsoDays.toFixed(1)}d
          </strong>
          <span className="text-[#57534E]">60d Target:</span>
          <strong className="font-mono-tabular text-[#047857]">
            {treasury.projected60dDsoDays.toFixed(1)}d (-
            {treasury.projected60dDsoDropDays.toFixed(1)}d)
          </strong>
        </div>
      </div>

      <div className="no-print grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <section
          aria-label="Configure installment schedule"
          className="lg:col-span-5 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 space-y-4"
        >
          <h2 className="font-display text-base font-bold text-[#1C1917] border-b border-[#E7E5E4] pb-3">
            Schedule Builder
          </h2>

          <div>
            <label
              htmlFor="plan-account"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Customer Account
            </label>
            <select
              id="plan-account"
              value={selectedAccountId}
              onChange={(e) => setManualAccountId(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm text-[#1C1917]"
            >
              {eligibleAccounts.map((s) => (
                <option key={s.account.id} value={s.account.id}>
                  {s.account.companyName} ({formatUsdCents(s.openBalanceCents)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="plan-tranches"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Tranches (2 to 4)
              </label>
              <select
                id="plan-tranches"
                value={trancheCount}
                onChange={(e) => setTrancheCount(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              >
                <option value={2}>2 Tranches</option>
                <option value={3}>3 Tranches</option>
                <option value={4}>4 Tranches</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="plan-down"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Down Payment (%)
              </label>
              <input
                id="plan-down"
                type="number"
                min={0}
                max={50}
                step={5}
                value={downPaymentPercent}
                onChange={(e) => setDownPaymentPercent(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              />
            </div>

            <div>
              <label
                htmlFor="plan-cadence"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Cadence (Days)
              </label>
              <select
                id="plan-cadence"
                value={cadenceDays}
                onChange={(e) => setCadenceDays(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              >
                <option value={14}>Bi-weekly (14d)</option>
                <option value={15}>Semi-monthly (15d)</option>
                <option value={30}>Monthly (30d)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="plan-start"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                First Tranche Date
              </label>
              <input
                id="plan-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="plan-actor"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Finance Approver
            </label>
            <input
              id="plan-actor"
              type="text"
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-xs text-[#1C1917]"
            />
          </div>

          <div className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1C1917]">
                Tranche Preview
              </span>
              <span className="font-mono-tabular font-bold text-[#047857]">
                {formatUsdCents(targetBalanceCents)}
              </span>
            </div>
            {previewTranches.map((t) => (
              <div
                key={t.index}
                className="flex items-center justify-between text-xs font-mono-tabular text-[#57534E]"
              >
                <span>
                  Tranche {t.index} ({t.dueDate})
                </span>
                <span className="font-semibold text-[#1C1917]">
                  {formatUsdCents(t.amountCents)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={Boolean(busyLabel)}
              onClick={() => void handleSavePlan(false)}
              className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={Boolean(busyLabel)}
              onClick={() => void handleSavePlan(true)}
              className="rounded-md bg-[#047857] px-3.5 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Approve &amp; Commit Runway
            </button>
          </div>
        </section>

        <div className="lg:col-span-7 space-y-5 min-w-0">
          {treasury.overdueInstallmentTrancheCount > 0 && (
            <div className="rounded-lg border border-[#CA8A04]/45 bg-[#FEF3C7] px-4 py-2.5 text-xs font-medium text-[#854D0E]">
              {treasury.overdueInstallmentTrancheCount} installment tranche(s) totaling{" "}
              <strong className="font-mono-tabular">
                {formatUsdCents(treasury.overdueInstallmentCents)}
              </strong>{" "}
              are past due as of {workspace.asOfDate}.
            </div>
          )}
          <WeightedRunwayChart
            treasury={treasury}
            asOfDate={workspace.asOfDate}
          />

          <section
            aria-label="Committed installment plans"
            className="rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-[#1C1917] border-b border-[#E7E5E4] pb-2.5">
              Active Payment Plans ({workspace.installmentPlans.length})
            </h2>

            {workspace.installmentPlans.map((plan) => (
              <div
                key={plan.id}
                className="rounded-lg border border-[#E7E5E4] bg-[#FCFBF7] p-3.5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-[#1C1917]">
                      {plan.companyName}
                    </p>
                    <p className="font-mono-tabular text-xs text-[#57534E]">
                      {formatUsdCents(plan.targetBalanceCents)} &bull;{" "}
                      {plan.status === "COMPLETED"
                        ? "Completed"
                        : plan.status === "APPROVED"
                          ? "Approved"
                          : "Proposed"}
                    </p>
                  </div>

                  {plan.status === "PROPOSED" && (
                    <button
                      type="button"
                      disabled={Boolean(busyLabel)}
                      onClick={() =>
                        void runMutation(
                          {
                            type: "approve_installment_plan",
                            planId: plan.id,
                            actorName,
                          },
                          "Approved payment plan"
                        )
                      }
                      className="rounded-md bg-[#047857] px-3 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Approve Plan
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {plan.tranches.map((t) => (
                    <div
                      key={t.index}
                      className="flex items-center justify-between gap-2 rounded border border-[#E7E5E4] bg-[#FFFFFF] px-2.5 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-tabular font-semibold text-[#1C1917]">
                          #{t.index} &bull; {formatUsdCents(t.amountCents)}
                        </p>
                        <p className="font-mono-tabular text-[11px] text-[#57534E]">
                          {t.dueDate}
                        </p>
                      </div>
                      {t.paid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065F46] whitespace-nowrap">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          Paid
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={Boolean(busyLabel)}
                          onClick={() =>
                            void runMutation(
                              {
                                type: "mark_tranche_paid",
                                planId: plan.id,
                                trancheIndex: t.index,
                                actorName,
                              },
                              `Settled tranche ${t.index}`
                            )
                          }
                          className="rounded border border-[#78716C] bg-[#FCFBF7] px-2 py-1 text-[11px] font-semibold text-[#1C1917] hover:bg-[#ECFDF5] hover:border-[#047857] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Mark Paid
                          <span className="sr-only">
                            {" "}
                            tranche {t.index} for {plan.companyName}
                          </span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>
        </div>
      </div>

      {activePlan && (
        <section aria-label="Printable agreement" className="space-y-3">
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#1C1917]">
              A4 Payment Plan Agreement Export
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(
                    renderInstallmentAgreementText(
                      activePlan,
                      activePlanAccount,
                      workspace.asOfDate
                    ),
                    `${activePlan.id}-agreement.txt`,
                    "text/plain;charset=utf-8"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Export TXT</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerBrowserDownload(
                    renderInstallmentAgreementMarkdown(
                      activePlan,
                      activePlanAccount,
                      workspace.asOfDate
                    ),
                    `${activePlan.id}-agreement.md`,
                    "text/markdown;charset=utf-8"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Export MD</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-3.5 py-1.5 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Print A4 PDF</span>
              </button>
            </div>
          </div>

          <PrintableDoc
            plan={activePlan}
            account={activePlanAccount}
            asOfDate={workspace.asOfDate}
          />
        </section>
      )}
    </div>
  );
}

export default function ForecastPage() {
  return (
    <Suspense
      fallback={
        <div className="h-96 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] animate-pulse" />
      }
    >
      <InstallmentForecastWorkbench />
    </Suspense>
  );
}
