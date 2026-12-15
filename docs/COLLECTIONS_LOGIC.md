# Collections, Aging, and Safety-Hold Logic

## 1. Integer-Cent Balance Math

Every monetary value is stored and computed in integer cents:

- `remainingBalanceCents = max(0, invoiceAmountCents - verifiedPaymentsCents - creditNotesCents)`
- `undisputedBalanceCents = max(0, remainingBalanceCents - min(remainingBalanceCents, disputedAmountCents))`

## 2. UTC Days Past Due (DPD) and Buckets

Calendar days are computed using `Date.UTC` midnight timestamps to eliminate timezone drift:

- If `remainingBalanceCents === 0`, bucket is `SETTLED` (`dpd = 0`).
- If `asOfDate <= dueDate`, bucket is `CURRENT` (`dpd = 0`).
- Otherwise `dpd = floor((asOfUtc - dueUtc) / 86400000)`:
  - `1..d1Max` (default `30`): `D1_30`
  - `d1Max+1..d2Max` (default `60`): `D31_60`
  - `d2Max+1..d3Max` (default `90`): `D61_90`
  - `> d3Max`: `D90_PLUS`

Policy validation requires `1 <= d1Max < d2Max < d3Max <= 365`.

## 3. Partial Bank Wire Reconciliation

When a bank wire arrives for a customer account:

1. If the wire carries an explicit `invoiceNumber` matching an open invoice on the account, it applies up to that invoice's `remainingBalanceCents`.
2. Any remaining wire amount allocates FIFO across open invoices ordered by earliest `dueDate` (and `invoiceNumber` tie-breaker).
3. Any excess beyond all open balances is recorded as `unappliedCreditCents` rather than creating negative invoice balances.

## 4. Context-Aware Safety-Hold Gates

Safety holds evaluate in priority order before any automated customer dunning notice can be released:

1. `HOLD_ACTIVE_P1_INCIDENT`: Triggered when `activeP1TicketCount > 0`. Blocks customer dunning and routes an internal escalation to the Account Manager. Re-engages automatically if `activeP1TicketCount` increases after a prior override.
2. `HOLD_BILLING_DISPUTE`: Triggered when `openLineItemDispute === true` or `disputedAmountCents > 0`. Isolates disputed vs. undisputed balance (`PARTIAL_UNDISPUTED_ONLY` when undisputed balance remains, `BLOCKED_BY_HOLD` if 100% disputed) and re-engages automatically if a new dispute opens after a prior override.
3. `SOFT_AM_HANDOFF`: Triggered when `activeRenewalOrExpansionCents > accountOpenBalanceCents * 2`. Requires recorded Account Manager co-approval (`am_coapproval`) before releasing customer notice.
4. `CONTROLLER_SIGNOFF_REQUIRED`: Triggered when the worst overdue invoice enters `D90_PLUS` (`LEGAL_ESCALATION`). Requires explicit Finance Controller sign-off.
5. `CLEAR_FOR_CADENCE`: No active blockers; eligible for Finance release.

## 5. DSO and Weighted 30/60-Day Cashflow Forecast

- `DSO = (totalOpenReceivablesCents / trailing90DayCreditSalesCents) * 90` (returns `0` if `trailing90DayCreditSalesCents <= 0`).
- Each open invoice contributes probability-weighted expected cash across `Days 1-15`, `16-30`, `31-45`, and `46-60` based on its bucket weight, dispute modifier, P1 hold deferral, and active installment tranches (scaling down regular bucket inflow proportionally to avoid double counting).
- Contracted installment schedules split `targetBalanceCents` across 2 to 4 tranches using integer division with the remainder cents placed in tranche 1 so the sum matches the target balance exactly, transitioning to `COMPLETED` once every tranche settles.
