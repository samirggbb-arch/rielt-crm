# BILLING-PAYMENT-PROVIDER-1

**Priority:** P1
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started (**BLOCKED on ACCOUNT-ORG-MODEL-1**, or explicitly accept building per-user then re-scoping)

## Why this matters
The product meters AI usage well (atomic dual-bucket ledger, admin overrides) but has **no way for a customer to pay**. `AiCreditPurchase` exists in schema but is orphaned (zero code references); credits only enter an account when an admin manually clicks grant-coins. Self-service SaaS requires customers to buy credits/plans themselves via a payment provider — using redirect/payment-link + signed webhook + internal ledger, never storing cards.

## Current verified state
- Strong: `backend/src/services/ai-credits.service.ts` — atomic debit (monthly then purchased), `AiUsageLedger` per spend, `isAiBlocked` gate → 402/403; admin grant/revoke surface (`adminBilling.service.ts`, `admin.routes.ts`).
- `AiCreditPurchase` (`packageCode`, `creditsAmount`, `priceRub`, `paymentStatus`, `paymentProvider`, `externalPaymentId @unique`) — **zero references in backend code**; fields effectively dead.
- No payment provider SDK/config (grep: no yookassa/stripe/cloudpayments/tinkoff/robokassa).
- No payment webhook endpoint (Telegram + Avito webhooks exist as the pattern to follow; webhook routes are mounted before the rate limiter).
- Billing is per `userId` today (will move to org per ACCOUNT-ORG-MODEL-1).

## Scope
- Self-service credit/package purchase: checkout initiation → provider redirect/payment link → signed webhook → ledger credit.
- Wire `AiCreditPurchase` lifecycle (PENDING → PAID/FAILED/EXPIRED) with idempotency on `externalPaymentId`.
- Reconciliation cron for stale PENDING (fail-closed).
- Frontend buy-credits modal + return/confirmation screen.
- Provider selection deferred — design provider-agnostic; **do not hardcode a provider without approval** (YooKassa is the likely RU choice).

## Out of scope
- Recurring subscription lifecycle / dunning (BILLING-PLAN-ENFORCEMENT-1 covers plan enforcement; recurring billing is a later task).
- Storing or handling card data (forbidden).
- Refund automation beyond a documented manual admin path (note as follow-up).

## Implementation plan
1. **Provider abstraction:** interface for createPayment(link) + verifyWebhook(signature) so the concrete provider is pluggable; pick provider on approval.
2. **Checkout endpoint:** `POST /api/payments/checkout` → create `AiCreditPurchase(PENDING)` for the org/user + package → return the provider payment link (redirect). No card data touches our servers.
3. **Webhook receiver:** `POST /api/payments/webhook/:provider` mounted **before** the rate limiter (like Telegram); verify provider signature; idempotent on `externalPaymentId`.
4. **Handler:** on PAID → `grantPurchasedCredits()` + flip purchase to PAID + audit log + ledger entry; ignore duplicate webhooks.
5. **Reconciliation:** scheduled job marks stale PENDING as EXPIRED/FAILED (fail-closed; never auto-grant).
6. **Frontend:** buy-credits modal → fetch checkout link → redirect → return page polls/confirms status.
7. **Admin visibility:** list pending/failed purchases.

## Acceptance criteria
- A test payment results in credits granted **exactly once** via the webhook (verified ledger + `AiCreditPurchase=PAID`).
- Webhook replay / duplicate is a no-op (idempotent).
- Invalid/forged webhook signature is rejected.
- Stale PENDING purchases are reconciled without granting credits.
- No card data is ever received, stored, or logged.
- Buy-credits UI completes the redirect→return→confirm loop.

## Tests / checks
- Simulated provider webhook (valid) → single grant; replay → no double grant.
- Forged signature → 4xx, no grant.
- Reconciliation on a stale PENDING → marked failed, no credit.
- Log scan: no card/PAN data, no secrets.

## Rollback plan
- Feature-flag checkout + webhook. Disabling reverts to admin-only manual grant (current behavior). `AiCreditPurchase` rows are additive; no destructive change to the existing ledger.

## Risks
- Webhook forgery/replay → fraudulent credits; mitigate with signature verification + idempotency.
- Double-grant on concurrent webhooks; mitigate with `externalPaymentId @unique` + transactional grant.
- Building per-user billing then re-scoping to org churn — prefer to land after ACCOUNT-ORG-MODEL-1.

## Dependencies
- **Blocked by ACCOUNT-ORG-MODEL-1** (org-scoped billing) — or explicitly mark as "building per-user, will re-scope".
- Provider choice requires owner approval.
- Pairs with BILLING-PLAN-ENFORCEMENT-1.

## Do-not-do list
- ❌ Do not store cards or implement direct card handling.
- ❌ Do not hardcode a payment provider without approval.
- ❌ Do not grant credits without a verified, signed webhook.
- ❌ Do not skip idempotency on `externalPaymentId`.
- ❌ Do not build this before the org model unless explicitly approved as per-user-then-rescope.
