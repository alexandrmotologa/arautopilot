# `arautopilot`: Architecture, Engineering and Vercel Deployment Master Plan

> B2B accounts receivable aging triage, P1-incident-aware dunning holds, DSO cash forecasting, and Finance collections workflow.
> Target positioning: Applied AI Engineer, RevOps & FinOps Automation Architect, Full-Stack Engineer.
> Ecosystem synergy: Complements `reconcileai` (Accounts Payable vendor bill matching) and `renewpilot` (outgoing vendor renewals and retention) by automating incoming customer invoice collections (Accounts Receivable) with 0% functional overlap.

## 1. Executive Summary and Strategic Positioning

### 1.1 Real-World Business Problem
B2B SaaS companies, agencies, and distributors leak working capital on overdue receivables because manual collections fail in two opposite ways:
1. **Unmonitored AR aging and partial wires:** Finance teams chase spreadsheets late when invoices cross 30, 60, or 90 days, failing to match partial bank wires or short-pays against disputed line items.
2. **Tone-deaf automated reminders:** Generic dunning sequences send final legal warnings to key enterprise accounts on the exact day the customer has an unresolved P1 production outage, an open billing dispute, or an active expansion deal in negotiation.

### 1.2 Ecosystem Audit Across `B:\workgit` (0% Overlap)
An audit of the existing financial and operational repositories in `B:\workgit` confirms zero functional overlap:
- `reconcileai`: Handles Accounts Payable 3-way matching on supplier bills (Purchase Orders, Goods Receipts, Vendor Invoices).
- `renewpilot`: Tracks customer renewal risk, contractual SLA credits, and QBR discount approvals.
- `disputeguard`: Compiles card-network chargeback evidence and Visa CE 3.0 representment dossiers.
- `expensepilot`: Audits employee travel, per-diem limits, and receipt compliance.
- `payrollguard`: Checks pre-close payroll variance, IBAN collisions, and pro-rata calculations.
- `vendorintake`: Audits pre-purchase SaaS/AI vendor DPAs and Shadow-AI overlap.
- `arautopilot` (this project): Owns **B2B Accounts Receivable collections, partial bank wire reconciliation, and DSO cashflow forecasting**. It ingests AR aging ledgers, partial bank remittances, and support/CRM health flags, enforces automatic **Safety Holds** whenever P1 tickets or disputed line items exist, models DSO and probability-weighted 30/60-day cash inflows, builds structured installment schedules, and gates external notices and legal escalation strictly on Finance sign-off.

### 1.3 Portfolio, GitHub and LinkedIn Positioning
- GitHub metadata coupling (13 topics across 4 dimensions):
  - Primary Domain: `accounts-receivable`, `finops`, `revops-automation`, `cashflow-forecasting`
  - Protocols / Formats: `csv-reconciliation`, `json-schema`, `pdf-export`
  - Engineering Patterns: `context-aware-dunning`, `deterministic-ledger`, `human-in-the-loop`
  - Stack / Category: `nextjs`, `typescript`, `supabase`
- 90-second demo workflow: Load an AR aging ledger alongside active CRM/Support flags (`CSV`), watch `arautopilot` reconcile partial wires against open invoices, place an enterprise account on **`HOLD_ACTIVE_P1_INCIDENT`** so no aggressive notice is sent, model a 3-tranche payment plan for an at-risk 75-day account, and export Finance-approved follow-up drafts and cashflow forecasts.

## 2. System Architecture

```text
+-----------------------------------------------------------------------+
|         Ledger Intake (AR Aging CSV + Bank Wires + Account Flags)     |
|   Invoices, Due Dates, Partial Payments, Active P1 / Renewal Context  |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|       Deterministic Collections Rule Engine & DSO Cash Forecaster     |
|                                                                       |
|  +-----------------------------+     +-----------------------------+  |
|  | Aging & Partial Remittance  |---->| Context Safety-Hold Gate    |  |
|  | - Current / 1-30 / 31-60 /  |     | - Active P1 outage -> HOLD  |  |
|  |   61-90 / 90+ buckets       |     | - Billing dispute -> HOLD   |  |
|  | - Ref first, FIFO fallback  |     | - Active upsell -> AM_SYNC  |  |
|  +-----------------------------+     +-----------------------------+  |
|                                                    |                  |
|                                                    v                  |
|  +-----------------------------------------------------------------+  |
|  |       DSO Impact Model, Installment Planner & Tone-Safe AI      |  |
|  |  - Probability-weighted 30/60d cash collection curve            |  |
|  |  - Gemini / OpenAI / Anthropic + deterministic templates        |  |
|  +-----------------------------------------------------------------+  |
+-------------------------------------|---------------------------------+
                                      |
             +------------------------+------------------------+
             v                                                 v
+-------------------------------+         +-----------------------------+
|  Supabase Postgres + Outbox   |         |  Finance Approval & Export  |
|  - testeazycode org (isolated |         |  - Release Dunning / Hold   |
|    arautopilot_* tables + RLS)|         |  - A4 Payment Plan Schedule |
|  - Rate Limits & Audit Log    |         |  - Aging & Cashflow CSV     |
+-------------------------------+         +-----------------------------+
```

## 3. Mathematical, Algorithmic, Edge-Case and Domain Rules

### 3.1 Exact Aging Buckets, Partial Remittances & DSO Formula
All currency values compute in integer cents (`BigInt`-safe integer arithmetic up to safe JS integer bounds):
- **Remaining Balance:** $\text{Balance} = \max(0, \text{InvoiceAmount} - \sum \text{VerifiedPayments} - \text{IssuedCreditNotes})$.
- **Undisputed Balance:** $\text{Undisputed} = \max(0, \text{Balance} - \min(\text{Balance}, \text{DisputedAmount}))$.
- **Days Past Due (DPD):** Calendar days computed in UTC midnight (`Date.UTC`) between `dueDate` and `asOfDate` (`0` if `asOfDate <= dueDate` or if `Balance === 0`). Buckets: `SETTLED (Balance = 0)`, `CURRENT (0 DPD)`, `D1_30 (1..d1Max)`, `D31_60 (d1Max+1..d2Max)`, `D61_90 (d2Max+1..d3Max)`, `D90_PLUS (> d3Max)`, with policy invariant `d1Max < d2Max < d3Max`.
- **Partial Bank Wire Reconciliation:** Incoming bank wires first match exact `invoiceNumber` references on the customer account. Any remaining wire amount allocates FIFO across the oldest overdue open invoices by `dueDate`. Any residual amount after all open invoices reach `$0` is tracked explicitly as `unappliedCreditCents` so funds are never dropped or turned into negative balances.
- **Days Sales Outstanding (DSO):**
  $$\text{DSO} = \frac{\text{TotalOpenReceivablesCents}}{\text{Trailing90DayCreditSalesCents}} \cdot 90$$
  When `Trailing90DayCreditSalesCents <= 0`, DSO returns `0` safely without `NaN` or division by zero.
- **Weighted 30/60-Day Cashflow Forecast:** Assigns deterministic collection probabilities by aging bucket (`CURRENT: 0.96`, `D1_30: 0.88`, `D31_60: 0.72`, `D61_90: 0.50`, `D90_PLUS: 0.25`) and explicit hold/dispute modifiers (`HOLD_BILLING_DISPUTE`: applies `disputedWeight: 0.35` to disputed lines while forecasting undisputed lines at bucket weight; `HOLD_ACTIVE_P1_INCIDENT`: defers 30-day collection probability by configurable deferral factor into 31-60d recovery). Scheduled installment tranches are mapped into `Days 1-15`, `Days 16-30`, `Days 31-45`, and `Days 46-60` runway buckets to calculate **Projected 30-Day and 60-Day DSO Reduction**.
- **Installment Split Exactness:** When splitting `targetBalanceCents` across `N` tranches (`2 <= N <= 4`) with optional down-payment percentage, integer floor division allocates base cents and assigns the exact remainder (`targetBalanceCents - sum(base)`) to the first tranche so the tranche sum always equals `targetBalanceCents` to the exact cent.

### 3.2 Context-Aware Safety-Hold Rules & Edge Cases
Before scheduling or releasing any customer cadence (`PRE_DUE_COURTESY`, `FRIENDLY_NUDGE`, `FIRM_REMINDER`, `FINAL_NOTICE`, `LEGAL_ESCALATION`):
1. If `activeP1TicketCount > 0`: force **`HOLD_ACTIVE_P1_INCIDENT`**, blocking customer dunning and routing an internal alert to the Account Manager instead of customer billing email. If an existing override was recorded at a lower P1 count and `activeP1TicketCount` increases later, the hold automatically re-engages.
2. If `openLineItemDispute === true` or `disputedAmountCents > 0`: force **`HOLD_BILLING_DISPUTE`**, isolating `disputedAmountCents` from `undisputedBalanceCents` so Finance can request payment strictly on undisputed lines.
3. If `activeRenewalOrExpansionCents > accountOpenBalanceCents * 2`: flag **`SOFT_AM_HANDOFF`** requiring Account Executive co-approval before firm or final wording.
4. Any account whose worst overdue invoice enters `LEGAL_ESCALATION` (`> 90 DPD`) triggers **`CONTROLLER_SIGNOFF_REQUIRED`** and cannot auto-dispatch external collections without explicit Finance Controller sign-off.
5. Overriding any Safety Hold requires a human actor name and an explicit rationale (minimum 8 characters), written to the immutable audit trail.

### 3.3 Security and Validation Guardrails
- AR Ledger CSV uploads capped at `4 MB` (`<= 2,000` invoice rows); malformed dates or negative amounts are rejected with clear line-level errors.
- RFC-4180 formula-injection escaping (`'` prefix for values beginning with `=`, `+`, `-`, `@`, `\t`, `\r`) enforced on all CSV exports.
- Per-IP rate limiting via Supabase (`arautopilot_rate_limits`: 5 AI drafts per 2 minutes, 25/day per hashed IP, 120/day global cap) with automatic deterministic template fallback when rate-limited or when no LLM key is configured.
- Anti-SSRF guard on outbound Slack `#finance-collections` / Webhook POST notifications (`https:` required, embedded credentials rejected, private/loopback/link-local/metadata IP ranges and `.local`/`.internal` hostnames blocked both pre-DNS and post-DNS resolution).

## 4. Core Workflows, Human Gates and UI Routes

1. `/` (**Receivables & Cashflow Command Center**):
   - Leads directly with the **30/60-Day Weighted Cashflow Runway Chart** paired side-by-side with the **Active P1-Incident Safety-Hold Shield List**.
   - Live treasury metrics: Total Open AR, Overdue (>30d), Active Safety Holds (`P1 / Dispute`), Current vs. 30/60-Day Projected DSO.
   - Aging distribution bars + Autopilot vs. Human Matrix + Outbox (`#finance-collections`, customer notice previews, Webhook POST).
2. `/collections` (**Aging Ledger, Partial Wire Matcher & Safety Holds**):
   - Account-by-account filterable ledger (`CSV Upload` or realistic B2B SaaS/Agency aging batch), displaying exact remaining balances, undisputed balances, matched partial wires, and automatic `HOLD_ACTIVE_P1_INCIDENT` / `HOLD_BILLING_DISPUTE` shields.
   - Human Gate controls per account: Draft & Release Tone-Safe Notice, Override Hold with Reason, Reconcile Bank Wire Remittance, or Jump to Installment Planner.
3. `/forecast` (**Installment Planner & 30/60-Day Cash Simulator**):
   - Configure structured 2-to-4 installment schedules on overdue accounts, inspect real-time impact on 30/60-day cash recovery and **DSO reduction**, and export A4 Printable Payment Plan Agreements (`.txt` / `.md` / Print A4).
4. `/policies` (**Dunning Cadences, Risk Weights & CSV Export**):
   - Customize bucket thresholds (`d1Max / d2Max / d3Max`), probability weights, safety-hold triggers, and export complete reconciled AR aging CSVs.

## 5. UX, Visual Design Identity, Accessibility and Persistence

- **Design Genre & Palette:** *Financial Treasury & Cashflow Runway Workspace* on Warm Ivory (`#FCFBF7`) with Treasury Emerald (`#047857`), Warm Brass (`#CA8A04`), Deep Espresso (`#1C1917`), and subtle `#E7E5E4` hairline cards.
- **Typography Pairing:** `Manrope` financial headings paired with `Inter` controls and `JetBrains Mono` (`tabular-nums`) for open balances, DSO metrics, and bank wire references.
- **Product UI:** Clean English-only FinOps SaaS UI (`EN`), `tabular-nums` across all balances, DPD counts, and DSO metrics, `white-space: nowrap; flex-shrink: 0` on all buttons, filter pills, and hold badges.
- **Responsive & WCAG 2.1 AA:** Verified across `320px` to `1920px` with zero horizontal overflow; Escape/backdrop close on modals; full keyboard navigation.
- **Supabase Persistence:** Isolated `arautopilot_*` tables inside `testeazycode` (`testeazycode-apps` / `sudzuehzbxdtnhyhgrxn`) with RLS secret gate + per-session workspace scoping and `localStorage` fallback.

## 6. Directory Structure

```text
B:\workgit\arautopilot\
├── src/
│   ├── app/
│   │   ├── page.tsx                         # Receivables & Cashflow Command Center
│   │   ├── collections/page.tsx             # Aging Ledger, Partial Wires & Safety Holds
│   │   ├── forecast/page.tsx                # Installment Planner & DSO Simulator
│   │   ├── policies/page.tsx                # Cadence Thresholds & CSV Exports
│   │   └── api/
│   │       ├── health/route.ts
│   │       ├── workspace/route.ts
│   │       ├── webhooks/dispatch/route.ts
│   │       └── ai/
│   │           └── draft-dunning/route.ts
│   ├── components/
│   │   ├── layout/                          # AppShell, SettingsModal
│   │   └── shared/                          # HitlBadge, ActionLoader, WeightedRunwayChart, SafetyHoldList, AgingBars, AuditOutbox, PrintableDoc
│   └── lib/
│       ├── ai/                              # client.ts, fallback.ts, rate-limit.ts
│       ├── domain/                          # aging.ts, dso.ts, safety-hold.ts, installments.ts, wire-matcher.ts, csv.ts, plan-doc.ts, labels.ts
│       ├── data/seed.ts                     # Realistic multi-tier B2B accounts, P1 holds & partial wires
│       ├── storage/                         # types.ts, supabase-server.ts, local-store.ts, store.tsx
│       └── utils/                           # download.ts, security.ts
├── docs/
│   ├── ARCHITECTURE.md
│   ├── COLLECTIONS_LOGIC.md
│   ├── supabase_schema.sql
│   └── images/
├── tests/                                   # Vitest aging math, DSO, wire matching, installments & safety-hold tests
├── .env.example
├── LICENSE
├── package.json
├── README.md
└── MASTER_PLAN.md
```

## 7. Implementation and Verification Roadmap

1. **Phase 1: Deterministic Aging, Partial Wire & Safety-Hold Engine (`src/lib/domain/`, `tests/`)**
   - Build exact cent balances, DSO calculations, bucket probabilities, wire matcher, installment splits, and P1/dispute safety-hold guards with full Vitest coverage.
2. **Phase 2: Tone-Calibrated Dunning API, Rate Limits & Persistence (`src/lib/ai/`, `src/lib/storage/`, `src/app/api/`)**
   - Implement `/api/ai/draft-dunning` with Zod validation and deterministic template fallback, anti-SSRF webhooks, and isolated `arautopilot_*` Supabase tables.
3. **Phase 3: UI Pages, Installment Plans & Exports (`src/app/`, `src/components/`)**
   - Build all 4 routes with `ActionLoader`, toast feedback, A4 printable payment-plan schedules, and reconciled CSV export.
4. **Phase 4: Audit, Accessibility, Media & Deployment**
   - Pass `vitest run`, `tsc --noEmit`, `eslint .`, `next build`, Playwright 6-viewport audit, `accesslumens` (`0` Critical/Serious), live Vercel deploy, and `mtlg-portfolio-sync`.
