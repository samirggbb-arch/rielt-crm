# FE-AI-CREDITS-UX-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
AI credits are the metered, monetizable resource, but there is **no user-facing credits/usage surface** — billing UI is admin-only. A pilot can't see their balance, what AI costs, or why AI got blocked. This is essential for self-service comprehension and for later monetization.

## Current verified state
- Backend balance/usage exist: `getAiBalance` (returns plan + monthly/purchased), `AiUsageLedger`, `isAiBlocked` gate; balance API consumed in `frontend/src/api/ai.ts`.
- Plan tiers: free=0, trial=100, pro=250, business=1000 monthly credits.
- Frontend billing is admin-only (`AdminUserBillingDrawer`, `AdminAiFinanceSection`); only `AiCoinExplain` helper exists user-side.
- No user page showing balance/usage/low-balance/blocked states.

## Scope
- User-facing AI credits view: current plan, monthly remaining + purchased balance, recent usage (read-only from existing ledger/balance APIs).
- Clear low-balance and AI-blocked states with guidance (link to plans once FE-BILLING-PLANS-UX-1 exists).
- Reuse `AiCoinExplain` for the "what is a credit" explainer.

## Out of scope
- Buying credits / plans UI (FE-BILLING-PLANS-UX-1).
- Any backend billing logic change (read-only consumer).
- Schema changes.

## Implementation plan
1. Add a Credits/Usage screen (Settings tab or dedicated page) consuming the existing balance/usage endpoints.
2. Render plan + monthly/purchased balances + recent usage list.
3. Add low-balance + blocked banners with guidance.

## Acceptance criteria
- User sees plan, monthly remaining, purchased balance, and recent AI usage.
- Low-balance and AI-blocked states are clearly shown.
- Read-only: no mutation of billing state.

## Tests / checks
- Manual: account with credits, near-zero, and blocked → correct states.
- Frontend build + lint green.

## Rollback plan
- Frontend-only; hide the page. No data impact.

## Risks
- None material (read-only). Ensure no admin-only data is exposed to non-admins.

## Dependencies
- Pairs with BILLING-SIGNUP-PROVISION-1 (so new users actually have a balance to show) and later FE-BILLING-PLANS-UX-1.

## Do-not-do list
- ❌ Do not expose admin/finance data to regular users.
- ❌ Do not mutate billing from this view.
- ❌ Do not add backend/schema changes.
