# CRM-PLATFORM-STABILIZATION-PLAN-1 — Sales-ready SaaS roadmap (index)

**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19). Planning/docs only.
**Phase target:** single-user sales readiness. **`ACCOUNT-ORG-MODEL-1` is parked** — harden the current per-user model and design billing to be org-portable later.

## Current single-user reality (verified)
- Tenant = `User`; no Organization/Workspace; `TeamMember` is a stub (cannot log in).
- Billing + AI credits scoped per user.
- Plan tiers: free=0, trial=100, pro=250, business=1000 monthly credits.
- `ensureAiCreditAccount` called **only** from admin billing; **signup does not provision** an account/trial.
- Frontend billing is **admin-only**; no user-facing credits/plans/buy surface.

## P0 — before showing to a paid pilot
1. [FE-STUB-PAGES-1](FE-STUB-PAGES-1.md)
2. [TASK-CREATE-MODAL-DASHBOARD-PARITY-1](TASK-CREATE-MODAL-DASHBOARD-PARITY-1.md) *(existing)*
3. [FE-AI-TELEGRAM-CLARITY-1](FE-AI-TELEGRAM-CLARITY-1.md) *(existing)*
4. [AUTH-UX-POLISH-1](AUTH-UX-POLISH-1.md)
5. [AUTH-CURRENT-USER-LOADING-1](AUTH-CURRENT-USER-LOADING-1.md)
6. [AUTH-SESSION-EXPIRY-UX-1](AUTH-SESSION-EXPIRY-UX-1.md)
7. [TELEGRAM-LINK-UX-1](TELEGRAM-LINK-UX-1.md)
8. [BILLING-SIGNUP-PROVISION-1](BILLING-SIGNUP-PROVISION-1.md)
9. [FE-AI-CREDITS-UX-1](FE-AI-CREDITS-UX-1.md)
10. [FE-EMPTY-ERROR-STATE-CONSISTENCY-1](FE-EMPTY-ERROR-STATE-CONSISTENCY-1.md)
11. [ONBOARDING-WIZARD-1](ONBOARDING-WIZARD-1.md) *(existing)*
12. [FE-MOBILE-TABLES-1](FE-MOBILE-TABLES-1.md) *(existing)*
13. [FE-DESIGN-SYSTEM-CARD-1](FE-DESIGN-SYSTEM-CARD-1.md) *(existing)*

## P1 — before accepting real payments
1. [BILLING-SUBSCRIPTION-STATUS-1](BILLING-SUBSCRIPTION-STATUS-1.md)
2. [BILLING-INVOICE-PAYMENT-MODEL-1](BILLING-INVOICE-PAYMENT-MODEL-1.md)
3. [BILLING-PLAN-ENFORCEMENT-1](BILLING-PLAN-ENFORCEMENT-1.md) *(existing)*
4. [BILLING-WEBHOOK-READY-1](BILLING-WEBHOOK-READY-1.md)
5. [FE-BILLING-PLANS-UX-1](FE-BILLING-PLANS-UX-1.md)
6. [AUTH-REFRESH-REVOCATION-1](AUTH-REFRESH-REVOCATION-1.md) *(existing)*
7. [AUTHZ-DB-ROLES-1](AUTHZ-DB-ROLES-1.md) *(existing)*
8. [BILLING-PAYMENT-PROVIDER-1](BILLING-PAYMENT-PROVIDER-1.md) *(existing)*

## P2 — after first pilot
1. [API-ERROR-ENVELOPE-1](API-ERROR-ENVELOPE-1.md) *(existing)*
2. [AUTH-CLEANUP-SUPABASE-1](AUTH-CLEANUP-SUPABASE-1.md)
3. Deeper design-system cleanup
4. i18n extraction
5. [CI-SECURITY-CHECKLIST-ENFORCE-1](CI-SECURITY-CHECKLIST-ENFORCE-1.md) *(existing)*

## Recommended first implementation bundle
Safe, no-schema, no auth/session risk, high demo value: **FE-DESIGN-SYSTEM-CARD-1** (foundation) + the quick-win trio **FE-STUB-PAGES-1 + TASK-CREATE-MODAL-DASHBOARD-PARITY-1 + FE-AI-TELEGRAM-CLARITY-1**.

## What not to do yet
- ❌ `ACCOUNT-ORG-MODEL-1` / `TEAM-INVITE-1` (parked; design billing org-portable).
- ❌ Real payment provider before the webhook/ledger/subscription foundation + plans UI (mock first).
- ❌ No card storage — redirect + signed webhook + internal ledger only.
- ❌ No destructive migrations; no dropping `userId` scoping.
- ❌ No plan-limit enforcement on prod without a feature flag + staging proof.

## Risk notes
- No-schema/safe: all FE-* tasks, AUTH-UX-POLISH-1, AUTH-CURRENT-USER-LOADING-1, AUTH-SESSION-EXPIRY-UX-1, BILLING-SIGNUP-PROVISION-1 (reuses existing model), FE-BILLING-PLANS-UX-1 (mock).
- Schema/migration (additive, staging-first): BILLING-SUBSCRIPTION-STATUS-1, BILLING-INVOICE-PAYMENT-MODEL-1, BILLING-PLAN-ENFORCEMENT-1, AUTH-REFRESH-REVOCATION-1, AUTHZ-DB-ROLES-1.
- Staging-first before prod: anything touching schema, auth/session, signup, or webhook routing.
