# ONBOARDING-WIZARD-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
After signup, users land on an empty `/app/dashboard` with only a dismissible `OnboardingCard` (3 steps, stored in localStorage, not recoverable once dismissed). There's no guided first-run, so new users — including paying pilots — can churn before adding a lead or connecting Telegram. A guided wizard converts signups into active users.

## Current verified state
- `OnboardingCard` in `frontend/src/features/dashboard/DashboardPage.tsx` (shows when no deals + no tasks + not dismissed; localStorage key `comisio.onboarding.seen.v1`).
- No post-signup redirect to an onboarding flow; signup → `/app/dashboard`.
- Telegram linking lives only in `/app/integrations`; no guided path to it.
- Settings "modules" toggle (show/hide CRM sections) not surfaced to new users.

## Scope
- Post-signup guided flow (wizard or progressive checklist): profile/company → connect Telegram → add first client → create first deal.
- Make the onboarding recoverable ("Take a tour"/"Show setup" entry point).
- Surface key choices (modules, team) at the right moment.

## Out of scope
- Org/team invitation flow (TEAM-INVITE-1) beyond linking to it.
- AI/Telegram explainer content depth (FE-AI-TELEGRAM-CLARITY-1 covers in-product clarity).
- Backend changes (onboarding state can be client-side or a small settings flag).

## Implementation plan
1. Add a post-signup route/flow; redirect new users there once.
2. Progressive checklist tied to real state (Telegram linked? first client? first deal?) so it self-completes.
3. Recoverable entry point in Help/Settings/dashboard.
4. Persist "onboarding completed/dismissed" more robustly than a single localStorage key (consider a user-settings flag so it survives devices).

## Acceptance criteria
- A new user is guided through connect-Telegram → first client → first deal.
- Checklist reflects real progress and can be reopened after dismissal.
- Existing users are unaffected (no forced re-onboarding).

## Tests / checks
- Fresh signup → wizard appears → steps complete as actions are taken.
- Dismiss → reopen via entry point.
- Existing account → no disruption.

## Rollback plan
- Frontend-only + optional settings flag; revert by removing the redirect/flow. No data migration.

## Risks
- Forcing a heavy wizard annoys power users — keep it skippable/progressive.
- Drift between checklist state and real data — derive from real state, not a separate counter.

## Dependencies
- Complements FE-AI-TELEGRAM-CLARITY-1.
- Telegram link step uses existing linking flow.

## Do-not-do list
- ❌ Do not block app access behind a mandatory wizard.
- ❌ Do not re-onboard existing users.
- ❌ Do not edit backend/schema beyond an optional settings flag.
