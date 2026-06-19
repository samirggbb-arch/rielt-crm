# AUTH-EMAIL-VERIFICATION-SETTINGS-CTA-1

**Priority:** P2
**Source:** Follow-up from AUTH-EMAIL-VERIFICATION-1 staging smoke (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Email verification (AUTH-EMAIL-VERIFICATION-1) ships with a dedicated `/auth/verify-pending` screen, but Settings/Profile/Account shows **no** verification status and **no** resend CTA. A verified user has no confirmation; an unverified user who navigates into Settings has no in-context way to resend. Surfacing status + resend in Settings improves clarity and support self-service.

## Current verified state
- `SettingsPage.tsx` tabs: profile, security, notifications, modules, team, billing, api — **none show email verification status** (grep: only "confirm password" fields).
- `/me` already returns `emailVerified` + `verificationRequired` (AUTH-EMAIL-VERIFICATION-1).
- `authApi.resendVerification()` exists and is rate-limited + cooldown-guarded.
- The user dropdown shows plan/coins but not verification status.

## Scope
- Show email-verification status in Settings (Profile or Security tab): "Email подтверждён" (verified) vs "Email не подтверждён" (unverified).
- For unverified users, a **"Отправить письмо ещё раз"** CTA calling `authApi.resendVerification()` with cooldown/429 handling (reuse VerifyPendingPage logic).
- Optional: a small badge in the profile/user menu.

## Out of scope
- Backend changes (status + resend already exist).
- Admin "mark verified" tooling (separate, if needed for support fallback).
- The verification flow itself.

## Implementation plan
1. Read `emailVerified` from the auth store / `/me`.
2. Add a status row + (when unverified) a resend button to the Settings Profile/Security tab.
3. Handle resend success / already-verified / 429 cooldown with clear copy (mirror VerifyPendingPage).
4. Frontend-only; no API/schema change.

## Acceptance criteria
- Verified users see a clear "verified" status in Settings.
- Unverified users see "not verified" + a working resend CTA (cooldown handled).
- No backend/schema changes.

## Tests / checks
- Manual: verified vs unverified account in Settings; resend success + cooldown.
- Frontend typecheck/build.

## Rollback plan
- Frontend-only; revert the Settings addition. No data impact.

## Risks
- Minor; UI only. Ensure no enumeration (status is the logged-in user's own).

## Dependencies
- Builds on AUTH-EMAIL-VERIFICATION-1 (status + resend API already shipped).

## Do-not-do list
- ❌ Do not add backend/schema changes.
- ❌ Do not expose other users' verification status.
- ❌ Do not bypass the resend cooldown.
