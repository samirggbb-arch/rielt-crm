# BILLING-PLAN-ENFORCEMENT-1

**Priority:** P1
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started (BLOCKED on ACCOUNT-ORG-MODEL-1)

## Why this matters
`PlanEntitlement` defines `monthlyAiCredits`, `maxUsers`, `maxClients`, `maxDeals` per plan, but **only `monthlyAiCredits` is honored** — seat/entity limits are never enforced (zero code references). For paid tiers to mean anything, plan limits and post-expiry restrictions must be enforced consistently and clearly.

## Current verified state
- `PlanEntitlement` model exists; `maxUsers/maxClients/maxDeals` unenforced.
- "Plan" today = which monthly-credit tier; assigned by admin via `/admin/users/:id/grant-plan`.
- `AiCreditAccount.isAiBlocked` is the only restriction lever; no seat/entity gating.
- No recurring subscription/expiry automation; no "subscription expired → restricted" state.
- Billing is per `userId` today (moves to org per ACCOUNT-ORG-MODEL-1).

## Scope
- Enforce plan limits at the org level: `maxUsers` (seats), `maxClients`, `maxDeals`.
- Define + enforce a post-expiry / unpaid state (read-only or AI-blocked per policy) with clear user messaging.
- Admin overrides remain (grant/extend/exempt).
- Wire enforcement consistently into create paths (clients/deals, member invites) and AI gating.

## Out of scope
- The payment provider itself (BILLING-PAYMENT-PROVIDER-1).
- The org model (ACCOUNT-ORG-MODEL-1).
- Designing the actual price/plan catalog (product/owner decision; this task enforces whatever entitlements exist).

## Implementation plan
1. Resolve the org's active plan + entitlements at request time.
2. Enforce on create endpoints: block (with a clear coded error + upgrade hint) when `maxClients`/`maxDeals` reached; block invite when `maxUsers` reached (coordinate with TEAM-INVITE-1).
3. Define expiry/unpaid state machine and what it restricts; surface a clear UI banner + blocked actions.
4. Keep admin overrides (extend period, raise limit, exempt) with audit logging.
5. Ensure AI credit gate and plan gate compose cleanly (no double/contradictory errors).

## Acceptance criteria
- Exceeding seat/client/deal caps is blocked with a clear, actionable message (not a 500).
- Expired/unpaid org enters the defined restricted state and the UI explains it.
- Admin can override limits/period; overrides are audit-logged.
- Solo/free accounts behave sensibly under default entitlements.

## Tests / checks
- Hit each cap (users/clients/deals) → blocked with coded error + upgrade hint.
- Expire an org → restricted actions enforced; banner shown.
- Admin override → cap raised/period extended; audit entry written.
- Plan gate + AI credit gate interaction → single coherent error.

## Rollback plan
- Feature-flag enforcement; disabling reverts to current unlimited behavior. Additive only; no data loss.

## Risks
- Over-strict enforcement locking out paying customers mid-work — make limits configurable + admin-overridable; fail toward access for edge cases, log them.
- Inconsistent enforcement across endpoints → loophole; centralize the check.

## Dependencies
- **Blocked by ACCOUNT-ORG-MODEL-1** (org-scoped plan).
- Pairs with BILLING-PAYMENT-PROVIDER-1 (what "paid/unpaid" means) and TEAM-INVITE-1 (seat enforcement).

## Do-not-do list
- ❌ Do not enforce before the org model lands.
- ❌ Do not hard-lock paying customers with no admin override path.
- ❌ Do not invent the price/plan catalog without owner approval.
- ❌ Do not return raw 500s for limit hits — use clear coded errors.
