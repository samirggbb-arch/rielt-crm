# ACCOUNT-ORG-MODEL-1

**Priority:** P1 (keystone — gates real multi-seat SaaS + org-scoped billing)
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started
**Size:** Large — MUST be split into substeps (see plan). Treat this file as the umbrella spec.

## Why this matters
The product is currently **single-user-per-tenant**: every entity is keyed by `userId`, there is no `Organization` model, `TeamMember` cannot log in, and AI-credit billing is per individual user. The core real-estate SaaS proposition — an agency with an owner + multiple agents sharing clients/deals, billed per org — **does not exist**. Introducing an `Organization`/`Workspace` tenant and re-scoping data from `userId` to `orgId` is the foundational change that everything else (team invites, org billing, plan/seat enforcement, roles) depends on. Building payments before this would mean building per-user billing and ripping it out.

## Current verified state
- `backend/prisma/schema.prisma`: no `Organization`/`Workspace`/`Agency` model.
- Tenant = `User`; all entities keyed by `userId`: Client, Deal, DealTask, DealActivity, DealShowing, Property, PropertyPhoto, UserSettings, ApiKey, TelegramLinkToken, AiCreditAccount, AiUsageLedger, AiCreditPurchase, AiJob, AiInsight.
- `TeamMember` = `{ email, role, ownerId }` only — **no password, no User relation, cannot authenticate**. Settings "team" tab is a contact list.
- `AiCreditAccount.userId @unique` → billing per user, not per org.
- `PlanEntitlement.maxUsers/maxClients/maxDeals` exist but unenforced.
- Telegram binding via `UserSettings.telegramChatId` (one chat ↔ one user).
- Tenant isolation today verified clean: services use `findFirst({ where: { id, userId } })`.

## Scope
- New `Organization` model (the tenant root); `User` gains org membership + role within an org.
- Safe migration: **each existing user → their own Organization**, becoming its owner; all their existing data re-associated to that org.
- Re-scope clients/deals/properties/tasks/settings/billing from `userId` to `orgId` where org-level sharing is intended; keep `userId` for "created by"/assignment where per-user attribution still matters.
- Preserve strict tenant isolation: queries scoped by `orgId`; cross-org access impossible.
- Provide the membership/role foundation that TEAM-INVITE-1, AUTHZ-DB-ROLES-1, and org-scoped billing build on.

## Out of scope (deferred to dependent tasks)
- Invitation/accept flow → TEAM-INVITE-1.
- Persisted role grants UI / full RBAC → AUTHZ-DB-ROLES-1.
- Payment provider → BILLING-PAYMENT-PROVIDER-1.
- Plan/seat limit enforcement → BILLING-PLAN-ENFORCEMENT-1.

## Implementation plan (split into substeps)
**Substep A — Schema foundation (additive):**
- Add `Organization`. Add `orgId` (nullable initially) to scoped models + a membership concept (`User.orgId` or a join `OrgMembership` with role) — decide owner/admin/agent roles.
- Migration adds columns without breaking existing reads.

**Substep B — Backfill migration (non-destructive):**
- For each existing user: create an Organization, set the user as owner, set `orgId` on all their rows. Idempotent, reversible, dry-runnable on a scratch DB.

**Substep C — Make `orgId` required + indexed:**
- After backfill verified, enforce non-null + indexes; keep `userId` columns for attribution.

**Substep D — Re-scope service/query layer:**
- Change data services to filter by `orgId` (resolved from the authenticated user's membership) instead of `userId`, preserving isolation. Update ownership checks.

**Substep E — Auth/session:**
- Resolve `orgId` + role at auth time; attach to request context (`req.orgId`, `req.role`).

**Substep F — Billing association:**
- Move/duplicate AI-credit account association to org level (or org-owns-account) so org-scoped billing is possible. Coordinate with BILLING-PLAN-ENFORCEMENT-1.

Each substep is its own PR with its own migration where applicable; **always commit schema + migration folder together**; run `tsc -b` (not `--noEmit`).

## Acceptance criteria
- Two users in the same org see shared clients/deals/properties/tasks as intended.
- A user in org A can never read/write org B's data (isolation tests pass).
- Every existing user has exactly one org (themselves as owner) with all prior data intact (row counts match pre-migration).
- Backfill migration is idempotent and verified on a scratch DB restore before prod.
- `tsc -b` + full backend test suite green.

## Tests / checks
- Migration dry-run on a scratch DB (uses OPS-DB-BACKUP-RESTORE-1 restore) → backfill correct, row counts preserved.
- Isolation tests: cross-org access attempts return 404/403.
- Per-existing-user: data fully visible post-migration.
- Regression: existing single-user flows unchanged for solo accounts.

## Rollback plan
- Additive substeps (A/B) are reversible: drop new columns/tables (no data loss to existing columns) since `userId` is retained throughout.
- Do not drop `userId` columns in this task — they remain the safety net and attribution source.
- Each substep PR independently revertible; never run the destructive enforcement (C) before backfill verification.

## Risks
- Largest blast radius in the codebase — every data query touched. Mitigate via substeps + tests + scratch-DB dry-run.
- Backfill correctness (orphaned rows, multi-tenant leakage) — verify counts and isolation before enforcing non-null.
- Telegram binding semantics (chat↔user vs chat↔org) — define explicitly during Substep E.

## Dependencies
- Requires OPS-DB-BACKUP-RESTORE-1 (scratch-DB restore + safety net) before running migrations.
- Blocks: TEAM-INVITE-1, BILLING-PAYMENT-PROVIDER-1, BILLING-PLAN-ENFORCEMENT-1, AUTHZ-DB-ROLES-1.

## Do-not-do list
- ❌ Do not drop `userId` columns in this task.
- ❌ Do not run the backfill on prod before a verified scratch-DB dry-run.
- ❌ Do not weaken tenant isolation during re-scoping.
- ❌ Do not bundle invitation/payment/role-UI work here — those are dependent tasks.
- ❌ Do not run migrations as part of THIS draft (planning only).
