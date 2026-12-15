<h1 align="center">ARAutopilot</h1>

<p align="center">
  B2B accounts receivable aging triage, partial bank wire reconciliation, P1-incident safety holds, DSO cashflow forecasting, and Finance-gated collections workflows.
</p>

<p align="center">
  <a href="docs/ARCHITECTURE.md">Architecture</a> &bull;
  <a href="docs/COLLECTIONS_LOGIC.md">Collections Logic</a> &bull;
  <a href="docs/supabase_schema.sql">Supabase Schema</a> &bull;
  <a href="MASTER_PLAN.md">Master Plan</a> &bull;
  <a href="LICENSE">MIT License</a>
</p>

## Overview

Finance and RevOps teams lose working capital when overdue customer invoices sit unmonitored in spreadsheets, and lose enterprise trust when automated dunning sends aggressive legal notices to accounts experiencing active P1 outages or open billing disputes.

`arautopilot` models incoming customer collections using integer-cent deterministic accounting and context-aware safety gates:

1. **AR aging and partial wire reconciliation**: Computes UTC calendar days past due (`CURRENT`, `1-30`, `31-60`, `61-90`, `90+`), matches incoming bank remittances by invoice reference first and oldest-due-date FIFO second, and tracks unapplied wire surpluses without negative balances.
2. **P1-incident and dispute safety holds**: Blocks automated customer dunning whenever an account has unresolved P1 support tickets (`HOLD_ACTIVE_P1_INCIDENT`), isolates disputed invoice lines from undisputed balances (`HOLD_BILLING_DISPUTE`), flags large active expansion deals (`SOFT_AM_HANDOFF`), and gates 90+ DPD escalation behind explicit Finance Controller sign-off.
3. **30/60-day weighted cashflow runway and DSO simulator**: Projects probability-weighted collections across `Days 1-15`, `16-30`, `31-45`, and `46-60` alongside contracted 2-to-4 tranche installment schedules, calculating exact DSO improvement and generating A4 printable payment-plan agreements.
4. **Tone-calibrated dunning and Finance approval gates**: Drafts follow-up notices using server or session-only BYOK LLM providers (Gemini, OpenAI, Anthropic) with Zod schema validation and instant deterministic templates when no key is configured or rate limits apply.

## Ecosystem Positioning (0% Overlap)

Within the `B:\workgit` FinOps and RevOps repository suite, `arautopilot` handles incoming customer invoice collections exclusively:

| Project | Domain Focus |
|---|---|
| `reconcileai` | Accounts Payable 3-way matching on supplier bills (PO, GRN, vendor invoice) |
| `renewpilot` | SaaS customer renewal risk scoring, SLA credit calculation, and QBR rescue briefs |
| `disputeguard` | Card-network chargeback compelling evidence and representment EV |
| `expensepilot` | Employee travel, per-diem, and corporate receipt compliance |
| `payrollguard` | Pre-close payroll variance checks and IBAN collision detection |
| `vendorintake` | Pre-purchase SaaS/AI vendor DPA auditing and Shadow-AI overlap detection |
| **`arautopilot`** | **B2B Accounts Receivable aging triage, partial wire matching, P1 safety holds, and DSO cashflow forecasting** |

## Architecture and Routes

| Route | Purpose |
|---|---|
| `/` | Treasury Command Center with the 30/60-day weighted cashflow runway chart paired with the active P1 safety-hold shield list, aging distribution, and audit outbox |
| `/collections` | Filterable account ledger, CSV aging ingestion (`<= 4 MB`), partial wire matcher, and Finance hold override and notice-release gates |
| `/forecast` | 2-to-4 tranche installment planner, real-time 30/60-day DSO reduction simulator, and A4 printable payment-plan agreements |
| `/policies` | Custom aging bucket thresholds, collection probability weights, hold policies, and formula-safe RFC-4180 CSV export |

## Quick Start

```bash
git clone https://github.com/alexandrmotologa/arautopilot.git
cd arautopilot
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. All core calculations, CSV uploads, partial wire reconciliation, installment scheduling, and deterministic dunning templates work locally with `localStorage` even without Supabase or external LLM keys.

### Environment Variables

See [.env.example](.env.example) for optional server-side configuration:
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`: Optional server keys for AI dunning drafts (users can also supply a session-only BYOK key in Settings).
- `ARAUTOPILOT_AI_PROVIDER`: Optional default provider (`auto`, `gemini`, `openai`, `anthropic`, `deterministic`).
- `SUPABASE_URL`, `SUPABASE_API_KEY`, `ARAUTOPILOT_SERVER_DB_SECRET`: Optional server-side persistence using the isolated schema in [docs/supabase_schema.sql](docs/supabase_schema.sql).
- `ARAUTOPILOT_OUTBOX_WEBHOOK_URL`: Optional default HTTPS webhook destination protected by anti-SSRF validation.

## Verification

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## License

[MIT](LICENSE)
