import { RequestedAiProvider } from "./client";

export function parseAiRequestConfig(headers: Headers): {
  providerOverride: RequestedAiProvider;
  byokApiKey: string;
} {
  const rawProvider = headers
    .get("x-arautopilot-provider")
    ?.trim()
    .toLowerCase();
  const providerOverride: RequestedAiProvider =
    rawProvider === "gemini" ||
    rawProvider === "openai" ||
    rawProvider === "anthropic" ||
    rawProvider === "deterministic"
      ? rawProvider
      : "auto";
  const byokApiKey = headers.get("x-arautopilot-api-key")?.trim() ?? "";
  return { providerOverride, byokApiKey };
}
