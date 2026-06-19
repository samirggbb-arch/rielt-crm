# AUTH-REFRESH-REVOCATION-1

**Priority:** P1
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Auth uses a static 7-day JWT in an httpOnly cookie. **Logout only clears the cookie** — the token stays valid server-side for its full 7 days, so a stolen token can't be revoked and there's no session invalidation. There's also no refresh: any 401 hard-redirects to login, losing form state. For paying customers (and admin accounts especially) this is an unacceptable session-security gap.

## Current verified state
- JWT HS256, `expiresIn = '7d'` (`backend/src/utils/jwt.ts`).
- Cookie: `httpOnly`, `secure` (prod), `sameSite=strict`, `maxAge` 7d (`auth.controller.ts`).
- Logout clears cookie only; no blacklist/version (`auth.controller.ts`).
- Frontend: any 401 → `logout()` + hard `window.location.href='/auth/login'` (`frontend/src/api/axios.ts`); no silent refresh.
- bcrypt(12), auth limiter 5/15min — solid baseline.

## Scope
- Short-lived access token + longer refresh token with rotation.
- Server-side revocation: invalidate sessions on logout (and on password change / admin force-logout) via a token version counter or refresh-token store/denylist.
- Frontend silent refresh before expiry; graceful handling that preserves UX (avoid losing form state on transient 401).

## Out of scope
- 2FA/TOTP (note as future).
- Passwordless/social login.
- Role model changes (AUTHZ-DB-ROLES-1).

## Implementation plan
1. Choose model: short access token (e.g. ~15 min) + refresh token (rotating) stored httpOnly; OR keep single token + a per-user `tokenVersion` bumped to revoke. Document trade-offs; prefer refresh+rotation.
2. Backend: `/auth/refresh` endpoint; persist refresh tokens (or tokenVersion) so logout/password-change/admin-force invalidate immediately.
3. Logout: revoke the refresh token / bump version (real server-side invalidation).
4. Frontend: silent refresh on near-expiry / on 401-once before redirecting; preserve in-flight UX where feasible.
5. Apply revocation on password change (`/auth/change-password`, reset).

## Acceptance criteria
- Logout immediately invalidates the session server-side (old token rejected).
- Access token is short-lived; refresh rotates and is revocable.
- Password change / reset invalidates existing sessions.
- Silent refresh works; users aren't bounced to login on every short gap.
- bcrypt + rate-limit baseline preserved.

## Tests / checks
- Logout → reuse old token → 401.
- Expired access token → silent refresh succeeds → request retried.
- Revoked refresh token → refresh denied.
- Password change → all prior sessions invalidated.

## Rollback plan
- Stage behind config: if refresh flow misbehaves, fall back to the current single 7-day token. Token store/version is additive; revert by disabling refresh + revocation checks.

## Risks
- Refresh-token theft → mitigate with rotation + reuse-detection.
- Distributed revocation needs a shared store (DB/Redis); ensure it's available in prod.
- UX regressions from aggressive expiry — tune access-token TTL.

## Dependencies
- Independent of the org model; coordinates with AUTHZ-DB-ROLES-1 (admin force-logout) and OPS-MONITORING-ALERTING-1 (auth anomaly signals).

## Do-not-do list
- ❌ Do not store refresh tokens or password material in logs.
- ❌ Do not weaken existing cookie flags (httpOnly/secure/sameSite) or bcrypt cost.
- ❌ Do not remove the auth rate limiter.
- ❌ Do not ship refresh without server-side revocation (the whole point).
