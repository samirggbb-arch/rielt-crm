# TELEGRAM-LINK-UX-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Telegram linking is the gateway to the product's headline AI features, but the flow is only reachable in Integrations with little guidance, and the link token has low entropy. A clear linking UX + stronger token makes onboarding land.

## Current verified state
- Linking: `POST /telegram/link-token` → `RIELT-` + 3 random bytes (~24-bit), 10-min expiry, single-use; bot links via `POST /telegram/bot/link` (bot-secret gated). Verified secure flow, just low entropy.
- UI: linking lives in `/app/integrations`; no guided path from dashboard/onboarding.

## Scope
- Clear, guided linking UX (from Integrations + a dashboard/onboarding entry point) with copyable token + bot deep link + connected-state feedback.
- Increase link-token entropy to ≥8 random bytes (code-only; no schema change).

## Out of scope
- Telegram mini-app feature changes.
- Backend auth/session changes beyond token generation.
- Schema changes.

## Implementation plan
1. Frontend: linking panel with status, copyable token, "Open bot" deep link, and success confirmation.
2. Surface a "Connect Telegram" CTA from the dashboard/onboarding (coordinate with FE-AI-TELEGRAM-CLARITY-1 / ONBOARDING-WIZARD-1).
3. Backend: widen token to ≥8 random bytes (generation only; storage unchanged).

## Acceptance criteria
- User can link from a guided path and sees a clear connected state.
- New link tokens are ≥64-bit entropy; still single-use + 10-min expiry.
- Existing already-issued tokens continue to work until expiry.

## Tests / checks
- Manual: generate token → link via bot → connected state shown.
- Token-entropy unit/contract check (length/format).
- Backend tests green.

## Rollback plan
- Token entropy change is code-only and backward-compatible; revert to prior generation if needed. Frontend revertible.

## Risks
- Touches token generation (linking users only) — staging-first; ensure bot link path still validates.

## Dependencies
- Complements FE-AI-TELEGRAM-CLARITY-1 and ONBOARDING-WIZARD-1.

## Do-not-do list
- ❌ Do not change the bot-secret gating or webhook auth.
- ❌ Do not log tokens.
- ❌ Do not break already-issued tokens.
