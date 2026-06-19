# BILLING-WEBHOOK-READY-1

**Priority:** P1
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Proves the **entire payment loop** (checkout → redirect → signed webhook → ledger credit) with a **mock provider and no real money**, so the architecture is verified before integrating YooKassa. Card data never touches our servers; we only ever handle a payment link + signed webhook + internal ledger.

## Current verified state
- No payment webhook exists. Telegram/Avito webhooks are the pattern (signed; mounted before the rate limiter).
- `grantPurchasedCredits()` + (after INVOICE-PAYMENT-MODEL) `AiCreditPurchase` lifecycle are the credit-application points.

## Scope
- Provider-agnostic interface: `createCheckout()` (returns a payment link) + `verifyWebhook(signature)`.
- A **mock provider** implementing both (self-issued link + self-signed webhook) for end-to-end testing.
- Webhook receiver `POST /api/payments/webhook/:provider` mounted **before** the rate limiter; signature-verified; idempotent on `externalPaymentId`.
- On valid PAID webhook → transition `AiCreditPurchase` + `grantPurchasedCredits()` exactly once.

## Out of scope
- Real provider credentials/wiring (BILLING-PAYMENT-PROVIDER-1).
- Plans/buy UI (FE-BILLING-PLANS-UX-1) beyond what's needed to trigger the mock.
- Org model.

## Implementation plan
1. Define the provider interface + a mock implementation.
2. Add the checkout endpoint (creates PENDING purchase, returns mock link).
3. Add the webhook receiver before the rate limiter; verify signature; idempotent.
4. Wire PAID → purchase PAID + credit grant (via INVOICE-PAYMENT-MODEL).
5. Tests: simulated signed webhook grants once; replay no-ops; bad signature rejected.

## Acceptance criteria
- A simulated signed webhook grants credits **exactly once**; replay is a no-op.
- Invalid/forged signature is rejected (no grant).
- No real money, no card data; mock only.
- Architecture is provider-swappable (mock → YooKassa later with no structural change).

## Tests / checks
- Contract/unit: valid webhook (single grant), replay (no-op), bad signature (reject).
- Webhook route ordering verified (before rate limiter).
- Backend tests green.

## Rollback plan
- Feature-flag checkout + webhook off → reverts to admin-only grant. Additive; no real-money exposure at any point.

## Risks
- Touches routing/middleware order (webhook before limiter) — staging-first; ensure no unauth path beyond the signed webhook.
- Idempotency is critical — `externalPaymentId @unique` + transactional grant.

## Dependencies
- Requires BILLING-INVOICE-PAYMENT-MODEL-1. Precedes BILLING-PAYMENT-PROVIDER-1.

## Do-not-do list
- ❌ Do not store cards / handle PAN.
- ❌ Do not grant without signature verification + idempotency.
- ❌ Do not connect a real provider in this task.
