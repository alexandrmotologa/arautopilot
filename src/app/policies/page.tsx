"use client";

import React, { useState } from "react";
import { Download, RotateCcw, Save } from "lucide-react";
import { DEFAULT_COLLECTIONS_POLICY } from "@/lib/data/seed";
import { exportReconciledAgingCsv } from "@/lib/domain/csv";
import { useWorkspace } from "@/lib/storage/store";
import { CollectionsPolicy } from "@/lib/storage/types";
import { triggerBrowserDownload } from "@/lib/utils/download";

export default function PoliciesPage() {
  const { workspace, treasury, runMutation, busyLabel, pushToast } =
    useWorkspace();

  const [draftPolicy, setDraftPolicy] = useState<CollectionsPolicy | null>(
    null
  );
  const [draftSalesUsd, setDraftSalesUsd] = useState<string | null>(null);

  const policy = draftPolicy ?? workspace.policy;
  const trailingSalesUsd =
    draftSalesUsd ??
    (workspace.trailing90DayCreditSalesCents / 100).toFixed(0);
  const hasUnsavedChanges = draftPolicy !== null || draftSalesUsd !== null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      policy.d1MaxDays >= policy.d2MaxDays ||
      policy.d2MaxDays >= policy.d3MaxDays
    ) {
      pushToast(
        "error",
        "Bucket thresholds must increase strictly (Bucket 1 < Bucket 2 < Bucket 3)."
      );
      return;
    }

    const salesNum = Number(trailingSalesUsd.replace(/[$,\s]/g, ""));
    if (!Number.isFinite(salesNum) || salesNum <= 0) {
      pushToast("error", "Trailing 90-day credit sales must be positive.");
      return;
    }

    await runMutation(
      {
        type: "update_policy",
        policy,
        trailing90DayCreditSalesCents: Math.round(salesNum * 100),
        actorName: "Treasury Controller",
      },
      "Updated collections policy"
    );
    setDraftPolicy(null);
    setDraftSalesUsd(null);
  };

  const handleResetDefaults = async () => {
    setDraftPolicy(null);
    setDraftSalesUsd(null);
    await runMutation(
      {
        type: "update_policy",
        policy: DEFAULT_COLLECTIONS_POLICY,
        trailing90DayCreditSalesCents: 68_500_000,
        actorName: "Treasury Controller",
      },
      "Restored default collections policy"
    );
  };

  const handleExportCsv = () => {
    const csv = exportReconciledAgingCsv(
      treasury.accountSummaries,
      workspace.asOfDate
    );
    triggerBrowserDownload(
      csv,
      `arautopilot-aging-${workspace.asOfDate}.csv`,
      "text/csv;charset=utf-8"
    );
    pushToast("success", "Exported formula-safe RFC-4180 aging CSV.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#1C1917] sm:text-3xl">
            Dunning Cadences, Risk Weights &amp; Exports
          </h1>
          <p className="mt-1 text-sm text-[#57534E]">
            Configure aging bucket cutoffs, weighted cashflow probabilities, safety-hold gates, and reconciled CSV exports (As of {workspace.asOfDate}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasUnsavedChanges && (
            <span className="inline-flex items-center rounded border border-[#CA8A04]/45 bg-[#FEF3C7] px-2.5 py-1.5 text-xs font-semibold text-[#854D0E] whitespace-nowrap shrink-0">
              Unsaved Changes
            </span>
          )}
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Export Reconciled CSV</span>
          </button>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleSave(e)}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        <section className="lg:col-span-6 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-[#1C1917] border-b border-[#E7E5E4] pb-3">
            Aging Thresholds &amp; DSO Denominator
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label
                htmlFor="d1-max"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Bucket 1 Max DPD
              </label>
              <input
                id="d1-max"
                type="number"
                min={5}
                max={45}
                value={policy.d1MaxDays}
                onChange={(e) =>
                  setDraftPolicy({ ...policy, d1MaxDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              />
            </div>

            <div>
              <label
                htmlFor="d2-max"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Bucket 2 Max DPD
              </label>
              <input
                id="d2-max"
                type="number"
                min={15}
                max={90}
                value={policy.d2MaxDays}
                onChange={(e) =>
                  setDraftPolicy({ ...policy, d2MaxDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              />
            </div>

            <div>
              <label
                htmlFor="d3-max"
                className="block text-xs font-semibold text-[#1C1917]"
              >
                Bucket 3 Max DPD
              </label>
              <input
                id="d3-max"
                type="number"
                min={30}
                max={180}
                value={policy.d3MaxDays}
                onChange={(e) =>
                  setDraftPolicy({ ...policy, d3MaxDays: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="trailing-sales"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Trailing 90-Day Credit Sales (USD)
            </label>
            <input
              id="trailing-sales"
              type="number"
              min={1000}
              step={500}
              value={trailingSalesUsd}
              onChange={(e) => setDraftSalesUsd(e.target.value)}
              className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
            />
          </div>

          <div className="space-y-2.5 border-t border-[#E7E5E4] pt-3">
            <label className="flex items-center justify-between gap-3 text-xs font-medium text-[#1C1917] cursor-pointer">
              <span>Pause Automated Dunning on Active P1 Outages</span>
              <input
                type="checkbox"
                checked={policy.blockAutoDunningOnP1}
                onChange={(e) =>
                  setDraftPolicy({
                    ...policy,
                    blockAutoDunningOnP1: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#047857]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs font-medium text-[#1C1917] cursor-pointer">
              <span>Isolate Disputed Line Items Before Billing Outreach</span>
              <input
                type="checkbox"
                checked={policy.blockAutoDunningOnDispute}
                onChange={(e) =>
                  setDraftPolicy({
                    ...policy,
                    blockAutoDunningOnDispute: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#047857]"
              />
            </label>

            <label className="flex items-center justify-between gap-3 text-xs font-medium text-[#1C1917] cursor-pointer">
              <span>Require Controller Sign-Off Beyond 90 DPD</span>
              <input
                type="checkbox"
                checked={policy.requireControllerSignoffOver90}
                onChange={(e) =>
                  setDraftPolicy({
                    ...policy,
                    requireControllerSignoffOver90: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-[#047857]"
              />
            </label>
          </div>
        </section>

        <section className="lg:col-span-6 rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 space-y-4">
          <h2 className="font-display text-base font-bold text-[#1C1917] border-b border-[#E7E5E4] pb-3">
            Collection Probability Weights (0.05 to 1.00)
          </h2>

          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["CURRENT", "Current (0 DPD)"],
                ["D1_30", "1-30 DPD"],
                ["D31_60", "31-60 DPD"],
                ["D61_90", "61-90 DPD"],
                ["D90_PLUS", "90+ DPD"],
                ["DISPUTED", "Disputed Lines"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label
                  htmlFor={`weight-${key}`}
                  className="block text-xs font-semibold text-[#1C1917]"
                >
                  {label}
                </label>
                <input
                  id={`weight-${key}`}
                  type="number"
                  min={0.05}
                  max={1}
                  step={0.01}
                  value={policy.weights[key]}
                  onChange={(e) =>
                    setDraftPolicy({
                      ...policy,
                      weights: {
                        ...policy.weights,
                        [key]: Number(e.target.value),
                      },
                    })
                  }
                  className="mt-1 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917]"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E7E5E4] pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(busyLabel)}
                onClick={() => void handleResetDefaults()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#1C1917] hover:bg-[#F5F2EA] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Restore Defaults</span>
              </button>

              {hasUnsavedChanges && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftPolicy(null);
                    setDraftSalesUsd(null);
                  }}
                  className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#57534E] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Discard
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={Boolean(busyLabel)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#047857] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Save Policy &amp; Recalculate</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
