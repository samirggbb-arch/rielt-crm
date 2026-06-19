# AUTHZ-DB-ROLES-1

**Priority:** P1
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started (best landed after ACCOUNT-ORG-MODEL-1)

## Why this matters
Authorization is binary and env-bound: admin = email present in `ADMIN_EMAILS`. There are no DB-backed roles, the `superadmin|admin|support|finance` type union is never enforced, and admin grant/revoke via UI is a stub. A compromised admin can't be revoked without a redeploy, and the org model needs owner/admin/agent roles to be meaningful.

## Current verified state
- `isAdmin.middleware.ts`: admin check parses `ADMIN_EMAILS` env, compares lowercased.
- `admin.service.ts`: role type union exists (`superadmin|admin|support|finance`) but is not enforced; grant/revoke admin is a stub ("Отзыв доступа через панель пока недоступен").
- No DB persistence of admin/role assignment; no audit-protected role changes via UI.
- `TeamMember.role` default `"agent"` exists but unused for authz.

## Scope
- DB-backed role model: platform-admin roles + org roles (owner/admin/agent) with persisted assignment.
- Middleware/guards enforce roles per route/action (replace env-only admin check; keep env as bootstrap/superadmin fallback).
- Admin UI to grant/revoke roles, with audit logging (`PlatformAuditLog` already exists).
- Force-logout / session invalidation on role revocation (coordinate with AUTH-REFRESH-REVOCATION-1).

## Out of scope
- The org/membership model itself (ACCOUNT-ORG-MODEL-1 provides org roles foundation).
- Full fine-grained per-field permissions (start with role-level gates).

## Implementation plan
1. Schema: persist role assignments (platform-level admin roles + org membership roles from ACCOUNT-ORG-MODEL-1).
2. Keep `ADMIN_EMAILS` only as a bootstrap superadmin path (so you can never lock yourself out); all other roles in DB.
3. Replace env-only admin gate with a role-aware guard; map admin routes to required roles.
4. Admin UI: list users + roles, grant/revoke, with `PlatformAuditLog` entries.
5. On revoke → invalidate the affected user's sessions (needs AUTH-REFRESH-REVOCATION-1).

## Acceptance criteria
- Roles are persisted in DB and enforced on protected routes/actions.
- Admin can grant/revoke roles via UI; every change is audit-logged.
- Revoking an admin takes effect without a redeploy (and invalidates their session).
- Bootstrap superadmin (env) still works as a lockout safeguard.
- Org roles (owner/admin/agent) gate org actions correctly.

## Tests / checks
- Role-gated endpoint denies insufficient role, allows sufficient.
- Grant/revoke via UI → DB updated + audit entry.
- Revoked admin → access denied immediately; session invalidated.
- Env bootstrap admin retains access.

## Rollback plan
- Keep the env `ADMIN_EMAILS` path functional throughout; if the DB role system misbehaves, fall back to env-only checks. Role tables are additive.

## Risks
- Lockout if env fallback removed prematurely — keep it as superadmin bootstrap.
- Privilege-escalation bugs in role checks — centralize the guard, test thoroughly.

## Dependencies
- Best after ACCOUNT-ORG-MODEL-1 (org roles).
- Session invalidation depends on AUTH-REFRESH-REVOCATION-1.

## Do-not-do list
- ❌ Do not remove the env superadmin bootstrap (lockout risk).
- ❌ Do not scatter ad-hoc role checks — use one guard.
- ❌ Do not allow self-escalation of roles.
- ❌ Do not skip audit logging on role changes.
