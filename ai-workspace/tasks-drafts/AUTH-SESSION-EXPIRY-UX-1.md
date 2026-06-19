# AUTH-SESSION-EXPIRY-UX-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
When the 7-day token expires, any 401 triggers a hard redirect to login, destroying in-progress form input with no explanation. A graceful expiry experience prevents pilot frustration and data loss. This is the UX subset of the larger refresh work, deliverable now without backend changes.

## Current verified state
- `frontend/src/api/axios.ts`: non-`STATUS_CHECK` 401 → `logout()` + `window.location.href='/auth/login'` (hard redirect, abrupt).
- `STATUS_CHECK_URLS` (Telegram/Avito status) already handle 401 gracefully.
- No silent refresh (full refresh is AUTH-REFRESH-REVOCATION-1).

## Scope
- Replace the abrupt redirect with a clear "session ended, please sign in again" notice.
- Preserve in-progress UX where feasible (avoid silently nuking an open form), or warn before navigating.
- Route back to the intended page after re-login (coordinate with AUTH-UX-POLISH-1 redirect capture).

## Out of scope
- Refresh tokens / server-side revocation (AUTH-REFRESH-REVOCATION-1).
- Backend/schema changes.

## Implementation plan
1. Intercept expiry 401s with a user-visible notice instead of an immediate hard reload.
2. Capture the current route for post-login return.
3. Keep `STATUS_CHECK` graceful handling unchanged.

## Acceptance criteria
- Token expiry shows a clear notice; user isn't dumped to a blank login with no context.
- Where feasible, open form data isn't silently lost.
- After re-login, user returns to the page they were on.

## Tests / checks
- Manual: force an expired/invalid token → observe notice + redirect-with-return.
- Confirm status-check endpoints still degrade gracefully (no false logout).

## Rollback plan
- Frontend-only; revert interceptor change. No data impact.

## Risks
- Touches the global 401 path (all users) — staging-first; ensure no redirect loops.

## Dependencies
- Pairs with AUTH-UX-POLISH-1 (return-route); superseded later by AUTH-REFRESH-REVOCATION-1.

## Do-not-do list
- ❌ Do not introduce redirect loops.
- ❌ Do not change token lifetime/semantics.
- ❌ Do not break STATUS_CHECK graceful 401 handling.
