# AUTH-CHANGE-EMAIL-BEFORE-VERIFY-1

**Priority:** P2
**Source:** Follow-up from AUTH-VERIFY-PENDING-RECOVERY-UX-1 (2026-06-20)
**Status:** DRAFT — not started (intentionally NOT implemented yet)

## Why this matters
A user can register with a typo'd or wrong email, never receive the verification link, and get stuck on `/auth/verify-pending`. Today's recovery actions (resend, password reset, logout) help, but if the **email address itself is wrong**, the only fix is to abandon the account. Allowing a signed-in, unverified user to **correct their email** before verification closes this trap. Deferred from the recovery-UX task because it's a sensitive, multi-step change that deserves its own scoped task.

## Current verified state
- Unverified users are gated to `/auth/verify-pending` (when `EMAIL_VERIFICATION_REQUIRED=true`).
- `User.email` is `@unique`; email is set at signup and not user-editable while unverified.
- Verification tokens are hashed/single-use/45-min (`EmailVerificationToken`); resend is rate-limited + cooldown.
- No endpoint exists to change email pre-verification.

## Scope
- Allow a signed-in **unverified** user to change their email, then re-issue verification to the new address.
- New authenticated endpoint (e.g. `POST /auth/change-email-unverified`) that: validates the new email, enforces uniqueness, updates `User.email`, **keeps `emailVerifiedAt = null`**, invalidates old verification tokens, issues a fresh one (fire-and-forget send).
- UI on `/auth/verify-pending`: "Изменить email" → small form → success ("Письмо отправлено на новый адрес").
- Abuse controls: rate-limit; only allowed while unverified.

## Out of scope
- Changing email for **verified** accounts (that needs confirm-both-addresses flow — separate task).
- Telegram-linked identity changes.
- Schema changes beyond what uniqueness/token reuse already supports (likely none — reuse existing models).

## Implementation plan
1. Backend: authenticated `change-email-unverified` service+controller+route; guard `emailVerifiedAt === null`; normalize + uniqueness check (neutral on collision to avoid enumeration); update email; `deleteMany` unused verification tokens; `issueEmailVerification` to the new address.
2. Frontend: inline "Изменить email" form on the pending page; loading/success/error UX; refresh displayed email.
3. Rate-limit the endpoint (reuse a limiter).
4. Tests: only-unverified-allowed, uniqueness/neutrality, token re-issue, no token/secret logged, fire-and-forget send.

## Acceptance criteria
- An unverified user can change their email and receives verification at the new address.
- A verified user cannot use this endpoint.
- Email uniqueness enforced; no account enumeration.
- Old verification tokens invalidated; signup/login behavior otherwise unchanged.

## Tests / checks
- Source-scan/unit: guard, uniqueness, token re-issue, fire-and-forget, no-token-log.
- Frontend typecheck/build; staging real-inbox test.

## Rollback plan
- Feature-flag or simply revert (additive endpoint + UI). No destructive schema change expected.

## Risks
- Account takeover via email change — restrict to **unverified** accounts only; rate-limit; neutral collision handling.
- Enumeration via uniqueness errors — keep responses neutral.

## Dependencies
- Builds on AUTH-EMAIL-VERIFICATION-1 + AUTH-VERIFY-PENDING-RECOVERY-UX-1.

## Do-not-do list
- ❌ Do not allow email change for verified accounts here.
- ❌ Do not reveal whether the new email already exists.
- ❌ Do not log tokens/secrets.
- ❌ Do not auto-verify the new email — it must go through verification.
