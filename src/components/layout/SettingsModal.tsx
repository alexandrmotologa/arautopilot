"use client";

import { useEffect, useState } from "react";
import { KeyRound, Webhook, X } from "lucide-react";
import { AiProviderChoice, useWorkspace } from "@/lib/storage/store";

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    aiProvider,
    byokKey,
    webhookUrl,
    setAiSettings,
    persistenceMode,
    workspaceId,
    runMutation,
    busyLabel,
  } = useWorkspace();

  const [provider, setProvider] = useState<AiProviderChoice>(aiProvider);
  const [keyInput, setKeyInput] = useState<string>(byokKey);
  const [webhookInput, setWebhookInput] = useState<string>(webhookUrl);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E7E5E4] bg-[#FFFFFF] p-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-[#E7E5E4] pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#047857] shrink-0" strokeWidth={1.75} />
            <h2
              id="settings-modal-title"
              className="font-display text-base font-bold text-[#1C1917]"
            >
              Treasury Console &amp; AI Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-md p-1.5 text-[#57534E] hover:bg-[#F5F2EA] hover:text-[#1C1917] focus-visible:outline-2 focus-visible:outline-[#047857] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <form
          className="mt-4 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setAiSettings(provider, keyInput, webhookInput);
            onClose();
          }}
        >
          <div>
            <label
              htmlFor="ai-provider-select"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Dunning Notice Drafter
            </label>
            <select
              id="ai-provider-select"
              autoFocus
              value={provider}
              onChange={(e) => setProvider(e.target.value as AiProviderChoice)}
              className="mt-1.5 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm text-[#1C1917] focus:border-[#047857] focus:outline-none"
            >
              <option value="auto">Auto (Server Key or BYOK, Deterministic Fallback)</option>
              <option value="gemini">Google Gemini (2.5 Flash)</option>
              <option value="openai">OpenAI (GPT-4o Mini)</option>
              <option value="anthropic">Anthropic (Claude 3.5 Haiku)</option>
              <option value="deterministic">Deterministic Template Only</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="byok-api-key"
              className="block text-xs font-semibold text-[#1C1917]"
            >
              Optional BYOK API Key (Session-Only)
            </label>
            <input
              id="byok-api-key"
              type="password"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="AIza... or sk-..."
              autoComplete="off"
              className="mt-1.5 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917] placeholder:text-[#57534E] focus:border-[#047857] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#57534E]">
              Sent only in request headers for live notice drafting; never stored in Postgres or localStorage.
            </p>
          </div>

          <div>
            <label
              htmlFor="webhook-target-url"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]"
            >
              <Webhook className="h-3.5 w-3.5 text-[#047857]" strokeWidth={1.75} />
              <span>Optional Outbox Webhook Target (HTTPS)</span>
            </label>
            <input
              id="webhook-target-url"
              type="url"
              value={webhookInput}
              onChange={(e) => setWebhookInput(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="mt-1.5 w-full rounded-md border border-[#78716C] bg-[#FCFBF7] px-3 py-2 text-sm font-mono-tabular text-[#1C1917] placeholder:text-[#57534E] focus:border-[#047857] focus:outline-none"
            />
          </div>

          <div className="rounded-md border border-[#E7E5E4] bg-[#F5F2EA] px-3 py-2.5 text-xs text-[#57534E] flex flex-wrap items-center justify-between gap-2">
            <span>
              Workspace: <strong className="font-mono-tabular text-[#1C1917]">{workspaceId}</strong>
            </span>
            <span className="font-mono-tabular font-semibold uppercase text-[#047857]">
              {persistenceMode}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E7E5E4]">
            <button
              type="button"
              disabled={Boolean(busyLabel)}
              onClick={() => {
                void runMutation({ type: "reset_workspace" }, "Reset sample portfolio");
                onClose();
              }}
              className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#991B1B] hover:bg-[#FEE2E2] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Seed Data
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#D6D3D1] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#1C1917] hover:bg-[#F5F2EA] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-md bg-[#047857] px-4 py-2 text-xs font-semibold text-[#FFFFFF] hover:bg-[#065F46] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
