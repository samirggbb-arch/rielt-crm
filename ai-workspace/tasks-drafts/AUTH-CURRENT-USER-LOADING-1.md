# AUTH-CURRENT-USER-LOADING-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
On refresh of a protected route, the app can flash the login page or empty UI before `/me` resolves, which looks broken to a pilot. A proper bootstrap gate makes the app feel solid.

## Current verified state
- `PrivateRoute` checks `useAuthStore(user)` + an `initialized` flag (`frontend/src/router/index.tsx`).
- `/auth/me` exists to load the current user.
- Bootstrap can momentarily render login/empty before auth resolves (flash/bounce).

## Scope
- A clear loading gate while `/me` bootstrap is in flight: render a spinner/skeleton, not login or protected content.
- Resolve auth once on app load; route only after resolution.

## Out of scope
- Token refresh (AUTH-REFRESH-REVOCATION-1).
- Auth form UX (AUTH-UX-POLISH-1).
- Backend/schema changes.

## Implementation plan
1. Ensure the auth store exposes a definite `initialized`/`loading` state.
2. Gate the router (or a top-level boundary) on that state with a loading UI.
3. Only redirect to login after bootstrap concludes "unauthenticated".

## Acceptance criteria
- Refreshing any protected route shows a loading state, then the page — no login flash, no bounce.
- Unauthenticated refresh resolves to login only after bootstrap completes.

## Tests / checks
- Manual: hard-refresh on each protected route (authenticated + unauthenticated).
- Throttled-network check: loading UI shows, no flash.

## Rollback plan
- Frontend-only; revert the gate. No data impact.

## Risks
- Touches auth bootstrap (all users) — staging-first; ensure no infinite-spinner on `/me` failure (fall through to login).

## Dependencies
- Pairs with AUTH-UX-POLISH-1; complements AUTH-SESSION-EXPIRY-UX-1.

## Do-not-do list
- ❌ Do not block the app indefinitely if `/me` errors — fail through to login.
- ❌ Do not change token/session semantics.
