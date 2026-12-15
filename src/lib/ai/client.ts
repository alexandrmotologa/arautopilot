import { z } from "zod";
import { formatUsdCents } from "../domain/aging";
import { EvaluatedAccountSummary } from "../domain/safety-hold";
import { DunningDraft } from "../storage/types";
import { buildDeterministicDunningDraft } from "./fallback";

const LlmDunningOutputSchema = z.object({
  subject: z.string().min(6).max(180),
  body: z.string().min(25).max(5000),
});

export type RequestedAiProvider =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deterministic";

export interface DraftDunningOptions {
  providerOverride?: RequestedAiProvider;
  byokApiKey?: string;
}

function resolveProviderAndKey(options: DraftDunningOptions): {
  provider: "gemini" | "openai" | "anthropic" | "deterministic";
  apiKey: string | null;
} {
  const envPref = (
    process.env.ARAUTOPILOT_AI_PROVIDER?.trim().toLowerCase() ?? "auto"
  ) as RequestedAiProvider;
  const preferred =
    options.providerOverride && options.providerOverride !== "auto"
      ? options.providerOverride
      : envPref;

  const byok = options.byokApiKey?.trim() || "";
  const geminiKey =
    preferred === "gemini" && byok
      ? byok
      : process.env.GEMINI_API_KEY?.trim() || "";
  const openaiKey =
    preferred === "openai" && byok
      ? byok
      : process.env.OPENAI_API_KEY?.trim() || "";
  const anthropicKey =
    preferred === "anthropic" && byok
      ? byok
      : process.env.ANTHROPIC_API_KEY?.trim() || "";

  if (preferred === "deterministic") {
    return { provider: "deterministic", apiKey: null };
  }
  if (preferred === "gemini") {
    return geminiKey
      ? { provider: "gemini", apiKey: geminiKey }
      : { provider: "deterministic", apiKey: null };
  }
  if (preferred === "openai") {
    return openaiKey
      ? { provider: "openai", apiKey: openaiKey }
      : { provider: "deterministic", apiKey: null };
  }
  if (preferred === "anthropic") {
    return anthropicKey
      ? { provider: "anthropic", apiKey: anthropicKey }
      : { provider: "deterministic", apiKey: null };
  }

  if (geminiKey || (byok && byok.startsWith("AIza"))) {
    return {
      provider: "gemini",
      apiKey: byok.startsWith("AIza") ? byok : geminiKey,
    };
  }
  if (openaiKey || (byok && byok.startsWith("sk-") && !byok.startsWith("sk-ant-"))) {
    return {
      provider: "openai",
      apiKey:
        byok.startsWith("sk-") && !byok.startsWith("sk-ant-") ? byok : openaiKey,
    };
  }
  if (anthropicKey || (byok && byok.startsWith("sk-ant-"))) {
    return {
      provider: "anthropic",
      apiKey: byok.startsWith("sk-ant-") ? byok : anthropicKey,
    };
  }

  return { provider: "deterministic", apiKey: null };
}

const SYSTEM_INSTRUCTION =
  "You are a B2B treasury and accounts receivable specialist. Return ONLY valid JSON with keys: subject (string), body (string). Never use em-dashes or en-dashes. Cite ONLY invoice numbers, ticket IDs, and dollar amounts present in the JSON payload. If primarySafetyHold is HOLD_ACTIVE_P1_INCIDENT, write an internal coordination note to the Account Manager pausing customer dunning. If primarySafetyHold is HOLD_BILLING_DISPUTE, request payment strictly for the undisputedBalance while acknowledging the disputed amount. Keep prose factual, polite, and concise.";

function buildPromptContext(
  summary: EvaluatedAccountSummary,
  asOfDate: string
): string {
  return JSON.stringify(
    {
      asOfDate,
      companyName: summary.account.companyName,
      billingContact: summary.account.billingContact,
      accountManager: summary.account.accountManager,
      primarySafetyHold: summary.primarySafetyHold,
      recommendedCadence: summary.recommendedCadence,
      activeP1TicketCount: summary.account.activeP1TicketCount,
      p1TicketRefs: summary.account.p1TicketRefs,
      disputeSummary: summary.account.disputeSummary,
      openBalance: formatUsdCents(summary.openBalanceCents),
      disputedBalance: formatUsdCents(summary.disputedBalanceCents),
      undisputedBalance: formatUsdCents(summary.undisputedBalanceCents),
      requestableBalance: formatUsdCents(summary.requestableBalanceCents),
      maxDpd: summary.maxDpd,
      invoices: summary.invoices
        .filter((i) => i.remainingBalanceCents > 0)
        .map((i) => ({
          invoiceNumber: i.invoiceNumber,
          dueDate: i.dueDate,
          dpd: i.dpd,
          remainingBalance: formatUsdCents(i.remainingBalanceCents),
          disputedAmount: formatUsdCents(i.cappedDisputedCents),
        })),
    },
    null,
    2
  );
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function sanitizeGeneratedText(text: string): string {
  return text.replace(/[\u2014\u2013]/g, "-").trim();
}

export function verifyDunningDraftGrounding(
  subject: string,
  body: string,
  summary: EvaluatedAccountSummary
): void {
  const combined = `${subject}\n${body}`;
  const allowedInvoices = new Set(
    summary.invoices.map((i) => i.invoiceNumber.trim().toUpperCase())
  );
  const citedMatches = combined.match(/\bINV-[A-Z0-9-]+\b/gi) ?? [];
  for (const token of citedMatches) {
    if (!allowedInvoices.has(token.toUpperCase())) {
      throw new Error(
        `Draft cited unrecognized invoice '${token}' outside account ledger.`
      );
    }
  }

  if (summary.primarySafetyHold === "HOLD_ACTIVE_P1_INCIDENT") {
    const lower = combined.toLowerCase();
    const mentionsAmOrHold =
      lower.includes(summary.account.accountManager.toLowerCase()) ||
      lower.includes("p1") ||
      lower.includes("hold_active_p1_incident") ||
      lower.includes("paused");
    if (!mentionsAmOrHold) {
      throw new Error(
        "P1-held account draft did not preserve internal P1 pause context."
      );
    }
  }
}

async function callGemini(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: "application/json",
      },
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error("Empty Gemini response");
  return { text, model };
}

async function callOpenAi(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_INSTRUCTION },
        { role: "user", content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("Empty OpenAI response");
  return { text, model };
}

async function callAnthropic(
  apiKey: string,
  prompt: string
): Promise<{ text: string; model: string }> {
  const model = "claude-3-5-haiku-latest";
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      temperature: 0.15,
      system: SYSTEM_INSTRUCTION,
      messages: [{ role: "user", content: prompt }],
    }),
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
  const data = (await res.json()) as {
    content?: Array<{ text?: string }>;
  };
  const text = data.content?.[0]?.text;
  if (!text) throw new Error("Empty Anthropic response");
  return { text, model };
}

export async function generateToneSafeDunningDraft(
  summary: EvaluatedAccountSummary,
  asOfDate: string,
  options: DraftDunningOptions = {}
): Promise<{
  draft: DunningDraft;
  fallbackUsed: boolean;
  fallbackReason: string | null;
}> {
  const fallback = buildDeterministicDunningDraft(summary, asOfDate);
  const { provider, apiKey } = resolveProviderAndKey(options);

  if (provider === "deterministic" || !apiKey) {
    return {
      draft: fallback,
      fallbackUsed: false,
      fallbackReason: null,
    };
  }

  const prompt = `Generate a tone-safe collections communication strictly from these verified account facts:\n${buildPromptContext(
    summary,
    asOfDate
  )}`;

  try {
    let raw: { text: string; model: string };
    if (provider === "gemini") {
      raw = await callGemini(apiKey, prompt);
    } else if (provider === "openai") {
      raw = await callOpenAi(apiKey, prompt);
    } else {
      raw = await callAnthropic(apiKey, prompt);
    }

    const parsedJson = extractJsonObject(raw.text);
    const validated = LlmDunningOutputSchema.parse(parsedJson);
    const cleanSubject = sanitizeGeneratedText(validated.subject);
    const cleanBody = sanitizeGeneratedText(validated.body);
    verifyDunningDraftGrounding(cleanSubject, cleanBody, summary);

    return {
      draft: {
        ...fallback,
        mode: "ai",
        engine: `${provider}:${raw.model}`,
        subject: cleanSubject,
        body: cleanBody,
      },
      fallbackUsed: false,
      fallbackReason: null,
    };
  } catch (err) {
    return {
      draft: fallback,
      fallbackUsed: true,
      fallbackReason:
        err instanceof Error ? err.message : "External LLM provider unavailable",
    };
  }
}

export function getAvailableAiCapabilities(): {
  hasServerGemini: boolean;
  hasServerOpenAi: boolean;
  hasServerAnthropic: boolean;
  defaultMode: string;
} {
  const hasServerGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasServerOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasServerAnthropic = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const defaultMode = hasServerGemini
    ? "gemini"
    : hasServerOpenAi
      ? "openai"
      : hasServerAnthropic
        ? "anthropic"
        : "deterministic";
  return {
    hasServerGemini,
    hasServerOpenAi,
    hasServerAnthropic,
    defaultMode,
  };
}
