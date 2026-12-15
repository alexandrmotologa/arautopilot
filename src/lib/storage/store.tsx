"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createSeedState } from "../data/seed";
import {
  evaluateWorkspaceTreasury,
  TreasuryForecastSummary,
} from "../domain/dso";
import {
  applyWorkspaceMutation,
  WorkspaceMutation,
} from "./local-store";
import {
  ArWorkspaceState,
  ArWorkspaceStateSchema,
  DunningDraft,
} from "./types";

export type AiProviderChoice =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deterministic";

interface ToastItem {
  id: string;
  tone: "success" | "warning" | "error";
  message: string;
}

interface WorkspaceContextValue {
  workspace: ArWorkspaceState;
  treasury: TreasuryForecastSummary;
  workspaceId: string;
  persistenceMode: "supabase" | "localStorage";
  loading: boolean;
  busyLabel: string | null;
  aiProvider: AiProviderChoice;
  byokKey: string;
  webhookUrl: string;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  pushToast: (tone: ToastItem["tone"], message: string) => void;
  setAiSettings: (
    provider: AiProviderChoice,
    byokKey: string,
    webhookUrl: string
  ) => void;
  runMutation: (mutation: WorkspaceMutation, label: string) => Promise<void>;
  generateDunningDraft: (accountId: string) => Promise<DunningDraft | null>;
  dispatchOutboxItem: (outboxId: string) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const STORAGE_KEY_PREFIX = "arautopilot_ws_v1_";
const WS_ID_KEY = "arautopilot_workspace_id";

function getOrCreateWorkspaceId(): string {
  if (typeof window === "undefined") return "default";
  const existing = window.localStorage.getItem(WS_ID_KEY);
  if (existing && /^[a-zA-Z0-9_-]{4,32}$/.test(existing)) {
    return existing;
  }
  const generated = `ws-${Math.random().toString(36).slice(2, 10)}`;
  window.localStorage.setItem(WS_ID_KEY, generated);
  return generated;
}

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [workspace, setWorkspace] = useState<ArWorkspaceState>(() =>
    createSeedState()
  );
  const [workspaceId, setWorkspaceId] = useState<string>("default");
  const [persistenceMode, setPersistenceMode] = useState<
    "supabase" | "localStorage"
  >("localStorage");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [aiProvider, setAiProvider] = useState<AiProviderChoice>("auto");
  const [byokKey, setByokKey] = useState<string>("");
  const [webhookUrl, setWebhookUrl] = useState<string>("");
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const mutationLockRef = useRef<boolean>(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (tone: ToastItem["tone"], message: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message }]);
      setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const id = getOrCreateWorkspaceId();
      let cachedState: ArWorkspaceState | null = null;
      const storedRaw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${id}`);
      if (storedRaw) {
        try {
          const parsed = ArWorkspaceStateSchema.safeParse(JSON.parse(storedRaw));
          if (parsed.success) {
            cachedState = parsed.data;
          }
        } catch {
          // Ignore corrupted local cache
        }
      }

      try {
        const res = await fetch(
          `/api/workspace?workspaceId=${encodeURIComponent(id)}`,
          { cache: "no-store" }
        );
        if (!res.ok) {
          if (!cancelled) {
            setWorkspaceId(id);
            if (cachedState) setWorkspace(cachedState);
          }
          return;
        }
        const data = (await res.json()) as {
          persistence: "supabase" | "localStorage";
          state: ArWorkspaceState;
        };
        if (cancelled) return;
        setWorkspaceId(id);
        setPersistenceMode(data.persistence);
        if (data.persistence === "supabase" && data.state) {
          setWorkspace(data.state);
          window.localStorage.setItem(
            `${STORAGE_KEY_PREFIX}${id}`,
            JSON.stringify(data.state)
          );
        } else if (cachedState) {
          setWorkspace(cachedState);
        }
      } catch {
        if (!cancelled) {
          setWorkspaceId(id);
          if (cachedState) setWorkspace(cachedState);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const persistLocal = useCallback(
    (id: string, next: ArWorkspaceState) => {
      try {
        window.localStorage.setItem(
          `${STORAGE_KEY_PREFIX}${id}`,
          JSON.stringify(next)
        );
      } catch {
        // Ignore quota errors
      }
    },
    []
  );

  const runMutation = useCallback(
    async (mutation: WorkspaceMutation, label: string) => {
      if (mutationLockRef.current) {
        pushToast("warning", "Another ledger update is still saving.");
        return;
      }
      mutationLockRef.current = true;
      setBusyLabel(label);
      try {
        const optimistic = applyWorkspaceMutation(workspace, mutation);
        setWorkspace(optimistic);
        persistLocal(workspaceId, optimistic);

        if (persistenceMode === "supabase") {
          const res = await fetch("/api/workspace", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ workspaceId, mutation }),
          });
          const data = (await res.json()) as {
            error?: string;
            state?: ArWorkspaceState;
          };
          if (!res.ok) {
            throw new Error(data.error || "Failed to save workspace change.");
          }
          if (data.state) {
            setWorkspace(data.state);
            persistLocal(workspaceId, data.state);
          }
        }
        pushToast("success", `${label} completed.`);
      } catch (err) {
        pushToast(
          "error",
          err instanceof Error ? err.message : "Operation failed."
        );
      } finally {
        mutationLockRef.current = false;
        setBusyLabel(null);
      }
    },
    [workspace, workspaceId, persistenceMode, persistLocal, pushToast]
  );

  const generateDunningDraft = useCallback(
    async (accountId: string): Promise<DunningDraft | null> => {
      const account = workspace.accounts.find((a) => a.id === accountId);
      if (!account) return null;

      setBusyLabel("Drafting tone-safe notice");
      try {
        const accountInvoices = workspace.invoices.filter(
          (i) => i.accountId === accountId
        );
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "x-arautopilot-provider": aiProvider,
        };
        if (byokKey.trim()) {
          headers["x-arautopilot-api-key"] = byokKey.trim();
        }

        const res = await fetch("/api/ai/draft-dunning", {
          method: "POST",
          headers,
          body: JSON.stringify({
            asOfDate: workspace.asOfDate,
            account,
            invoices: accountInvoices,
            policy: workspace.policy,
          }),
        });
        const data = (await res.json()) as {
          draft?: DunningDraft;
          fallbackUsed?: boolean;
          fallbackReason?: string | null;
          error?: string;
        };
        if (!res.ok || !data.draft) {
          throw new Error(data.error || "Failed to generate draft.");
        }

        await runMutation(
          { type: "save_dunning_draft", accountId, draft: data.draft },
          data.fallbackUsed
            ? "Saved deterministic fallback draft"
            : "Saved AI dunning draft"
        );
        if (data.fallbackUsed && data.fallbackReason) {
          pushToast("warning", data.fallbackReason);
        }
        return data.draft;
      } catch (err) {
        pushToast(
          "error",
          err instanceof Error ? err.message : "Failed to draft notice."
        );
        return null;
      } finally {
        setBusyLabel(null);
      }
    },
    [workspace, aiProvider, byokKey, runMutation, pushToast]
  );

  const dispatchOutboxItem = useCallback(
    async (outboxId: string) => {
      const item = workspace.outbox.find((m) => m.id === outboxId);
      if (!item) return;

      setBusyLabel("Dispatching outbox notice");
      try {
        const res = await fetch("/api/webhooks/dispatch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            outboxId: item.id,
            targetUrl: webhookUrl.trim() || undefined,
            subject: item.subject,
            channel: item.channel,
            recipient: item.recipient,
            payload: item.payloadJson,
          }),
        });
        const data = (await res.json()) as {
          dispatched?: boolean;
          deliveryStatus?: "sent" | "failed";
          error?: string;
        };
        const status = data.deliveryStatus === "sent" ? "sent" : "failed";
        await runMutation(
          { type: "update_outbox_status", outboxId, deliveryStatus: status },
          status === "sent" ? "Dispatched outbox item" : "Recorded failed dispatch"
        );
        if (!res.ok && data.error) {
          pushToast("error", data.error);
        }
      } catch (err) {
        pushToast(
          "error",
          err instanceof Error ? err.message : "Dispatch failed."
        );
      } finally {
        setBusyLabel(null);
      }
    },
    [workspace.outbox, webhookUrl, runMutation, pushToast]
  );

  const setAiSettings = useCallback(
    (provider: AiProviderChoice, key: string, url: string) => {
      setAiProvider(provider);
      setByokKey(key);
      setWebhookUrl(url);
      pushToast("success", "Console settings updated for this session.");
    },
    [pushToast]
  );

  const treasury = useMemo(
    () => evaluateWorkspaceTreasury(workspace),
    [workspace]
  );

  const value: WorkspaceContextValue = {
    workspace,
    treasury,
    workspaceId,
    persistenceMode,
    loading,
    busyLabel,
    aiProvider,
    byokKey,
    webhookUrl,
    toasts,
    dismissToast,
    pushToast,
    setAiSettings,
    runMutation,
    generateDunningDraft,
    dispatchOutboxItem,
  };

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used inside WorkspaceProvider.");
  }
  return ctx;
}
