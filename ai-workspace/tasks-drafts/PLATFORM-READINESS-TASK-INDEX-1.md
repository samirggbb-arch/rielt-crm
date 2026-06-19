# PLATFORM-READINESS-TASK-INDEX-1

Index of task drafts derived from **PLATFORM-READINESS-AUDIT-1** (2026-06-19).
Planning/documentation only — no code/schema/env/deploy changes. Commit base: `034590d` (origin/main = origin/dev).

## P0 — blockers before sales / make the live system safe
1. [OPS-DB-BACKUP-RESTORE-1](OPS-DB-BACKUP-RESTORE-1.md) — nightly pg_dump → encrypted off-host, retention, restore dry-run on scratch DB. **Recommended first.**
2. [OPS-MONITORING-ALERTING-1](OPS-MONITORING-ALERTING-1.md) — health/uptime/error tracking + bot 409 + gateway + 5xx alerts + log rotation.
3. [SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1](SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1.md) — resolve HIGH advisory; no `--force`; preserve password-reset email. *(updated existing draft)*
4. [LEGAL-152FZ-PRIVACY-1](LEGAL-152FZ-PRIVACY-1.md) — counsel brief; privacy policy / consent / cross-border transfer (no in-house legal conclusions).
5. [AI-REDACTION-1](AI-REDACTION-1.md) — redact PII before EU gateway/Anthropic; local merge-back; preserve deterministic parsing.
6. [COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1](COOLIFY-PROD-BOT-OWNERSHIP-RECONCILE-1.md) — reconcile manual prod bot vs Coolify; no Deploy/Restart until controlled switch. *(updated existing draft)*

## P1 — needed for paid pilots
7. [ACCOUNT-ORG-MODEL-1](ACCOUNT-ORG-MODEL-1.md) — **keystone**; introduce Organization, migrate user-as-tenant safely (each user → own org), re-scope to orgId. Split into substeps.
8. [TEAM-INVITE-1](TEAM-INVITE-1.md) — real invitable members with login (replace stub TeamMember). *Blocked by #7.*
9. [BILLING-PAYMENT-PROVIDER-1](BILLING-PAYMENT-PROVIDER-1.md) — redirect/payment-link + signed webhook + ledger; no card storage; provider TBD. *Blocked by #7.*
10. [BILLING-PLAN-ENFORCEMENT-1](BILLING-PLAN-ENFORCEMENT-1.md) — enforce PlanEntitlement seats/clients/deals + expiry state. *Blocked by #7.*
11. [AUTH-REFRESH-REVOCATION-1](AUTH-REFRESH-REVOCATION-1.md) — short access token + refresh rotation + server-side revocation on logout.
12. [AUTHZ-DB-ROLES-1](AUTHZ-DB-ROLES-1.md) — DB-backed roles replacing env-only admin; audit-logged grant/revoke. *Best after #7.*

## P2 — polish
13. [ONBOARDING-WIZARD-1](ONBOARDING-WIZARD-1.md) — guided post-signup flow; recoverable.
14. [FE-AI-TELEGRAM-CLARITY-1](FE-AI-TELEGRAM-CLARITY-1.md) — explain AI widgets + Telegram value in-product.
15. [FE-MOBILE-TABLES-1](FE-MOBILE-TABLES-1.md) — mobile card views for deals/tasks/showings; kanban scroll affordance.
16. [FE-DESIGN-SYSTEM-CARD-1](FE-DESIGN-SYSTEM-CARD-1.md) — shared Card/StatusBadge; remove duplicated card/badge CSS.
17. [API-ERROR-ENVELOPE-1](API-ERROR-ENVELOPE-1.md) — standardize `{error,code,details?}` everywhere (overlaps BL-191).
18. [CI-SECURITY-CHECKLIST-ENFORCE-1](CI-SECURITY-CHECKLIST-ENFORCE-1.md) — automate mechanical pre-merge checks as merge-blocking CI.

## Key dependency chain
`OPS-DB-BACKUP-RESTORE-1` → enables safe migrations for → `ACCOUNT-ORG-MODEL-1` → unblocks `TEAM-INVITE-1`, `BILLING-PAYMENT-PROVIDER-1`, `BILLING-PLAN-ENFORCEMENT-1`, `AUTHZ-DB-ROLES-1`.
`SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1` → unblocks the `npm audit` gate in `CI-SECURITY-CHECKLIST-ENFORCE-1` and the email path in `TEAM-INVITE-1`.

## Recommended first implementation task
**OPS-DB-BACKUP-RESTORE-1** — highest-probability irreversible failure on the already-live system, self-contained, no dependency on the org-model decision, and a prerequisite safety net for later migrations.
