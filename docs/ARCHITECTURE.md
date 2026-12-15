# ARAutopilot Architecture

## System Overview

`arautopilot` separates deterministic accounting from AI drafting and external delivery:

1. **Deterministic Domain Layer (`src/lib/domain/`)**: Runs purely in integer cents and UTC calendar dates. Computes aging buckets, partial wire allocations, DSO metrics, probability-weighted 30/60-day cashflow curves, safety-hold gates, and installment schedules without side effects or network calls.
2. **Persistence Layer (`src/lib/storage/`)**: Uses a workspace-scoped state model backed by isolated `arautopilot_*` tables in Supabase Postgres (via a server-side RLS secret header) and falls back cleanly to browser `localStorage` when Supabase credentials are absent.
3. **AI Dunning and Rate-Limit Layer (`src/lib/ai/`)**: Supports Gemini, OpenAI, and Anthropic via server env keys or session-only BYOK headers. All model outputs are validated against a Zod schema, checked against account facts (avoiding fabricated invoice numbers or aggressive language during active P1 holds), and backed by deterministic collections templates.
4. **Outbound Webhook and Export Security (`src/lib/utils/`)**: Enforces anti-SSRF validation (HTTPS only, private/loopback/metadata IP blocking pre- and post-DNS resolution) on webhook dispatch and RFC-4180 formula-injection escaping on CSV exports.

## Data Flow

1. User uploads an AR aging CSV (`<= 4 MB`, `<= 2,000` rows), logs a bank wire remittance, or works with the seeded B2B portfolio.
2. `aging.ts` and `wire-matcher.ts` reconcile exact invoice balances, isolating disputed amounts from undisputed amounts.
3. `safety-hold.ts` evaluates P1 ticket counts, line-item disputes, active expansion ratios, and `90+ DPD` legal thresholds to assign each account a clear hold or release status.
4. `dso.ts` and `installments.ts` project 30-day and 60-day cash recovery across `Days 1-15`, `16-30`, `31-45`, and `46-60` and compute DSO reduction.
5. Finance Controllers review held accounts, override holds with a written audit reason when appropriate, approve installment plans, and dispatch notices or Slack/webhook alerts through the audit outbox.
