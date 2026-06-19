# TEAM-INVITE-1

**Priority:** P1
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started (BLOCKED on ACCOUNT-ORG-MODEL-1)

## Why this matters
Real-estate agencies need an owner to invite agents who can actually log in and work shared clients/deals. Today `TeamMember` is a stub (`email`, `role`, `ownerId`) with no password and no `User` relation — invited "members" cannot authenticate. Without real invitable members, multi-seat SaaS and per-seat billing are impossible.

## Current verified state
- `TeamMember` model: `{ email, role default "agent", ownerId }` — contact list only, no login.
- Settings has a "team" tab surfacing this list (`frontend/src/features/settings`).
- No invitation token, no accept flow, no email invite, no membership-to-User link.
- Auth is email+password with bcrypt(12) (`backend/src/services/auth.service.ts`).

## Scope
- Real invitation flow: owner/admin invites by email → invitee receives a link → accepts → sets password → becomes a `User` who is a member of the org with a role.
- Single-use, expiring invite tokens.
- Membership management: list members, pending invites, revoke invite, remove member, change role (role enforcement lands with AUTHZ-DB-ROLES-1).
- Replace/migrate the stub `TeamMember` into the org-membership model from ACCOUNT-ORG-MODEL-1.

## Out of scope
- The org/tenant model itself (ACCOUNT-ORG-MODEL-1).
- Full RBAC enforcement of role permissions (AUTHZ-DB-ROLES-1) — this task wires roles into membership; enforcement is the other task.
- Seat-limit enforcement (BILLING-PLAN-ENFORCEMENT-1).

## Implementation plan
1. Schema: invitation model (token, email, orgId, role, expiresAt, usedAt, invitedByUserId); link membership to `User`.
2. Backend: create-invite (owner/admin only), accept-invite (creates/links User, sets password, joins org), list/revoke/remove endpoints — all org-scoped.
3. Email: send invite link via existing email util (coordinate with SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1; reuse `sendPasswordResetEmail` pattern).
4. Frontend: invite UI in Settings "team" tab; accept-invite page (set password); pending/active member list.
5. Migrate existing stub `TeamMember` rows into the new membership model (or mark legacy).

## Acceptance criteria
- Owner invites an email → invitee receives a link → accepts → can log in and sees the org's shared data per role.
- Invite tokens are single-use and expire.
- Revoking a pending invite prevents acceptance; removing a member revokes their access.
- All invite/membership endpoints are org-scoped and reject cross-org actions.

## Tests / checks
- Invite → accept → login happy path.
- Expired/used token rejected; revoked invite rejected.
- Cross-org invite/list/remove attempts denied.
- Email send verified (staging transport).

## Rollback plan
- Feature is additive (new invite model + endpoints + UI). Disable the invite UI/endpoints to revert; existing single-owner accounts unaffected.

## Risks
- Invite-link interception → set someone else's password; mitigate with short expiry, single-use, and email-bound tokens.
- Race between invite accept and org/seat limits — coordinate with BILLING-PLAN-ENFORCEMENT-1.

## Dependencies
- **Blocked by ACCOUNT-ORG-MODEL-1** (needs org + membership + role foundation).
- Email path depends on SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1 being resolved (shared nodemailer).
- Pairs with AUTHZ-DB-ROLES-1 for permission enforcement.

## Do-not-do list
- ❌ Do not start before ACCOUNT-ORG-MODEL-1 lands.
- ❌ Do not issue long-lived or reusable invite tokens.
- ❌ Do not allow cross-org invitation or membership management.
- ❌ Do not log invite tokens or passwords.
