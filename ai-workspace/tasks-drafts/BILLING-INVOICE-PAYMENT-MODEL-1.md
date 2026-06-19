# BILLING-INVOICE-PAYMENT-MODEL-1

**Priority:** P1
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
`AiCreditPurchase` exists in schema but is **orphaned** (zero code references); there is no payment/invoice record lifecycle. Before any provider integration, the internal record of intended/confirmed purchases must exist and be the source of truth the webhook updates.

## Current verified state
- `AiCreditPurchase` (`packageCode`, `creditsAmount`, `priceRub`, `paymentStatus`, `paymentProvider`, `externalPaymentId @unique`, `expiresAt`) — present, unused.
- `grantPurchasedCredits()` exists (used by admin grant) and would be the credit-application point.
- No invoice/payment record is written anywhere today.

## Scope
- Activate the `AiCreditPurchase` lifecycle: create PENDING on checkout intent; transition to PAID/FAILED/EXPIRED.
- Idempotency on `externalPaymentId`.
- Define purchase packages (code → credits → priceRub) — owner-confirmable.
- Optional additive invoice/receipt fields if needed.

## Out of scope
- The webhook endpoint + provider abstraction (BILLING-WEBHOOK-READY-1) — this task is the record model it updates.
- Real provider (BILLING-PAYMENT-PROVIDER-1).
- Org model.

## Implementation plan
1. Define package catalog (code/credits/priceRub) — confirm with owner.
2. Service to create a PENDING `AiCreditPurchase` for a user + package.
3. State transitions PENDING→PAID/FAILED/EXPIRED; on PAID call `grantPurchasedCredits()` exactly once (idempotent on `externalPaymentId`).
4. Additive schema only if required (e.g., invoice number/receipt URL); commit schema + migration together.

## Acceptance criteria
- A purchase can be created (PENDING) and transitioned through its lifecycle.
- PAID applies purchased credits exactly once; duplicate `externalPaymentId` is rejected.
- Records are auditable; no card data stored.

## Tests / checks
- Unit: lifecycle transitions + idempotent PAID.
- Backend tests green; migration (if any) dry-run on scratch DB.

## Rollback plan
- Feature-flag; additive schema revertible. Until wired to a webhook, no real money flows.

## Risks
- Possible additive migration → staging-first. Double-grant risk mitigated by `externalPaymentId @unique` + transactional grant.

## Dependencies
- Consumed by BILLING-WEBHOOK-READY-1; pairs with BILLING-SUBSCRIPTION-STATUS-1.

## Do-not-do list
- ❌ Do not store cards or any PAN data.
- ❌ Do not apply credits without idempotency.
- ❌ Do not run destructive migrations.
