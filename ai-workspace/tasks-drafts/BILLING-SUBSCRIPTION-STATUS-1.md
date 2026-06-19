# BILLING-SUBSCRIPTION-STATUS-1

**Priority:** P1
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
There is no notion of subscription lifecycle (trial → active → expired). The account has a plan + period but no derivable status or expiry behavior, which is required before charging and before restricting unpaid users.

## Current verified state
- `AiCreditAccount` has `plan`, `periodStart`, `periodEnd`, `monthlyCreditsLimit/Used`, `purchasedCreditsBalance`, `isAiBlocked`.
- No status field/state machine; no expiry-driven behavior; `isAiBlocked` is a manual admin lever only.
- Billing per user (design org-portable).

## Scope
- A derivable subscription status (trial / active / expired / free) from plan + period (+ payment state once it exists).
- Additive schema only if needed (e.g., a status/`expiresAt` column) — prefer deriving from existing fields where possible.
- Status exposed to backend gating (BILLING-PLAN-ENFORCEMENT-1) and frontend (FE-AI-CREDITS-UX-1 / FE-BILLING-PLANS-UX-1).

## Out of scope
- Enforcing restrictions (BILLING-PLAN-ENFORCEMENT-1).
- Payment capture (BILLING-WEBHOOK-READY-1 / PROVIDER).
- Org model.

## Implementation plan
1. Define the status state machine + the source fields (derive first; add additive columns only if necessary).
2. Implement a `getSubscriptionStatus(userId)` helper.
3. Surface status in balance/billing responses.
4. If schema needed: additive migration (status/`expiresAt`), commit schema + migration together; staging-first.

## Acceptance criteria
- Each account yields a clear status (trial/active/expired/free) with an expiry timestamp.
- Status is consumable by enforcement + frontend.
- Existing accounts map to a sensible status with no data loss.

## Tests / checks
- Unit: status derivation across plan/period permutations.
- Backend tests green; migration (if any) dry-run on scratch DB.

## Rollback plan
- If additive columns added: revertible (additive). Derivation-only version has nothing to roll back. Feature-flag consumers.

## Risks
- Possible schema migration → staging-first, additive, non-destructive.

## Dependencies
- Feeds BILLING-PLAN-ENFORCEMENT-1, BILLING-INVOICE-PAYMENT-MODEL-1, FE-BILLING-PLANS-UX-1.

## Do-not-do list
- ❌ Do not run destructive migrations.
- ❌ Do not enforce restrictions here (that's PLAN-ENFORCEMENT).
- ❌ Do not couple to a specific payment provider.
