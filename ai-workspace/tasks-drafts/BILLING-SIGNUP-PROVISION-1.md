# BILLING-SIGNUP-PROVISION-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
A new user today gets **no AI-credit account and no trial credits** — `ensureAiCreditAccount` is only called from admin billing code, so self-service signups silently see `free`/0 and AI does nothing until an admin intervenes. For pilots to experience the product's AI value, signup must auto-provision an account (trial or free) with credits.

## Current verified state
- `PLAN_MONTHLY_CREDITS`: free=0, trial=100, pro=250, business=1000 (`ai-credits.service.ts`).
- `ensureAiCreditAccount(userId, plan='free')` exists; **called only** from `adminBilling.service.ts` (3 sites). Not from `auth.service.register`.
- `getAiBalance` returns a synthetic `free`/0 view when no account row exists.
- Billing scoped per user (org model parked; design provision to be org-portable later).

## Scope
- On signup, create an `AiCreditAccount` and grant a starting allotment (recommend **trial = 100** monthly credits, period set) — exact policy owner-confirmable.
- Idempotent (re-running for an existing user is a no-op).
- Emit the initial `AiUsageLedger` grant entry (as `ensureAiCreditAccount`/grant already do).

## Out of scope
- Subscription status/expiry model (BILLING-SUBSCRIPTION-STATUS-1).
- Payments (BILLING-WEBHOOK-READY-1 / BILLING-PAYMENT-PROVIDER-1).
- Plan-limit enforcement (BILLING-PLAN-ENFORCEMENT-1).
- New schema (reuse existing `AiCreditAccount`).

## Implementation plan
1. Hook account provisioning into the register flow (`auth.service.register`), calling the existing `ensureAiCreditAccount` + monthly grant for the chosen starting plan.
2. Make it idempotent and transaction-safe with user creation (or immediately after, fail-soft if grant fails — log, don't block signup).
3. Confirm starting policy with owner (trial vs free; amount; period length).

## Acceptance criteria
- Every new signup has an `AiCreditAccount` with the starting plan + credits + period.
- Re-provisioning an existing user is a no-op (idempotent).
- Signup never fails because of a provisioning error (fail-soft + logged).
- Existing users are unaffected.

## Tests / checks
- Backend test: new signup → account exists with expected plan/credits + ledger grant entry.
- Idempotency test: second call no-ops.
- Staging: sign up a fresh user → AI works within the granted allotment.

## Rollback plan
- Feature-flag the provisioning call; disabling reverts to admin-only provisioning. No schema change to revert. Existing accounts untouched.

## Risks
- Touches the signup flow (new users) — staging-first. No schema/migration. Fail-soft so signup is never blocked.

## Dependencies
- Enables FE-AI-CREDITS-UX-1 (something to display).
- Coordinates with BILLING-SUBSCRIPTION-STATUS-1 (period/expiry).

## Do-not-do list
- ❌ Do not block signup if provisioning fails (fail-soft + log).
- ❌ Do not add schema in this task.
- ❌ Do not hardcode a trial policy without owner confirmation.
- ❌ Do not double-grant (must be idempotent).
