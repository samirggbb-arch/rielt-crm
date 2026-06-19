# AUTH-UX-POLISH-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Auth screens are the first thing a paid pilot touches. Today the flows work but lack consistent loading/disabled/error states and correct post-login redirect, which reads as unpolished and can lose form input. Frontend-only, safe, high demo value.

## Current verified state
- Endpoints solid: signup/login/logout/forgot/reset/change-password/me/telegram-miniapp.
- Login maps some error codes to Russian text; other forms are less consistent.
- Cookie auth `httpOnly + secure(prod) + sameSite=strict`; bcrypt(12); auth limiter 5/15m.
- 401 → hard redirect to `/auth/login` (`frontend/src/api/axios.ts`) — abrupt; covered more deeply by AUTH-SESSION-EXPIRY-UX-1.
- No deep-link return after login (lands on dashboard regardless of intended route).

## Scope
- Consistent submit-pending (disabled button + spinner), field-level validation, and server-error display across login, register, forgot-password, reset-password, change-password.
- Correct post-login redirect to the originally requested protected route.
- Clean logout → `/auth/login` with state cleared and no protected-content flash.

## Out of scope
- Token refresh / revocation (AUTH-REFRESH-REVOCATION-1).
- Current-user bootstrap gating (AUTH-CURRENT-USER-LOADING-1).
- Backend auth changes / schema.

## Implementation plan
1. Standardize a form-state pattern (pending/disabled/error) and apply to all auth forms.
2. Add per-field error rendering tied to validation + server responses.
3. Capture intended route on guard redirect; restore it after successful login.
4. Ensure logout clears auth store + navigates to login without flashing protected UI.

## Acceptance criteria
- Every auth form shows submit-pending, per-field errors, and server-error states.
- Deep-linking to a protected route → login → returns to that route.
- Logout lands on login, no protected flash, store cleared.

## Tests / checks
- Manual: each form happy/error path; wrong password; expired reset token.
- Deep-link redirect round-trip verified.
- Frontend build + lint green.

## Rollback plan
- Frontend-only; revert the components. No data/runtime impact.

## Risks
- Touches auth flows (all users) — verify on staging; no behavior change to tokens.

## Dependencies
- Pairs with AUTH-CURRENT-USER-LOADING-1 and AUTH-SESSION-EXPIRY-UX-1.

## Do-not-do list
- ❌ Do not change cookie flags, bcrypt cost, or rate limiter.
- ❌ Do not alter token lifetime here.
- ❌ Do not log credentials.
