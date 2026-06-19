# FE-BILLING-PLANS-UX-1

**Priority:** P1
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
To accept payment, users need a place to see plans/tariffs and buy credits. Built against the **mock** checkout first (BILLING-WEBHOOK-READY-1), this proves the buy flow end-to-end before the real provider is connected.

## Current verified state
- Plan tiers exist backend-side (free/trial/pro/business).
- No user-facing plans or buy surface; billing UI is admin-only.
- `AiCoinExplain` helper exists for the credit explainer.

## Scope
- Plans/tariffs page (plan comparison + current plan).
- Buy-credits flow that calls the checkout endpoint and redirects (mock provider first), then returns + confirms status.
- Clear post-purchase + low-balance/upgrade prompts (ties to FE-AI-CREDITS-UX-1).

## Out of scope
- Backend payment logic (BILLING-WEBHOOK-READY-1 / INVOICE-PAYMENT-MODEL / PROVIDER).
- Real provider branding/keys.
- Org model.

## Implementation plan
1. Plans page: tiers, current plan, CTA.
2. Buy-credits: fetch checkout link → redirect → return page polls/confirms purchase status.
3. Wire to mock provider first; swap to real provider when BILLING-PAYMENT-PROVIDER-1 lands (no UI structural change).

## Acceptance criteria
- User sees plans + current plan and can complete a **mock** buy that credits the account on webhook confirmation.
- Return/confirmation screen reflects PAID/PENDING/FAILED accurately.
- No card data handled in the frontend.

## Tests / checks
- Manual: mock buy → redirect → return → balance increases after webhook.
- Frontend build + lint green.

## Rollback plan
- Frontend-only; hide the page / disable buy. No data impact.

## Risks
- None material (UI). Ensure no secrets/keys in frontend; redirect only.

## Dependencies
- Requires BILLING-WEBHOOK-READY-1 (+ INVOICE-PAYMENT-MODEL). Pairs with FE-AI-CREDITS-UX-1; finalized by BILLING-PAYMENT-PROVIDER-1.

## Do-not-do list
- ❌ Do not collect card data in the frontend (redirect only).
- ❌ Do not embed provider secret keys client-side.
- ❌ Do not ship the real provider before owner approval.
