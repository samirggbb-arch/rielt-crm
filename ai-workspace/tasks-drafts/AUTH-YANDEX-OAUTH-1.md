# AUTH-YANDEX-OAUTH-1

**Priority:** P2
**Source:** Follow-up from AUTH-EMAIL-VERIFICATION-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Yandex OAuth ("Войти через Яндекс") lowers signup friction for the RU market and yields a pre-verified email (Yandex confirms it), sidestepping our SMTP dependency for those users. Out of scope for the email-verification task; tracked here.

## Current verified state
- Auth is email+password (bcrypt) with JWT cookie; Supabase fallback is dead (default-off).
- Email verification (flag-gated) added in AUTH-EMAIL-VERIFICATION-1.
- No social/OAuth login exists.

## Scope
- Yandex OAuth login/signup: redirect flow, callback, account link/create, JWT issue.
- Treat Yandex-provided email as verified (set `emailVerifiedAt`), provisioning trial credits like a verified signup.
- Link to an existing account by email (with care to avoid account takeover).

## Out of scope
- Other providers (Google/VK) — separate tasks.
- Phone auth (AUTH-PHONE-REGISTRATION-DISCOVERY-1).
- Org model.

## Implementation plan
1. Register a Yandex OAuth app (owner; secrets in env, not repo).
2. Backend: OAuth start + callback endpoints; verify state; fetch profile; create/link user; issue JWT.
3. Mark email verified on Yandex login; provision trial via `ensureAiCreditAccount`.
4. Frontend: "Войти через Яндекс" button on login/signup.
5. Security: state/nonce, exact redirect URI allowlist, link-by-email guardrails.

## Acceptance criteria
- A user can sign up/log in via Yandex and lands in the CRM (verified).
- Email-collision linking is safe (no takeover).
- JWT/cookie behavior matches password login.

## Tests / checks
- OAuth callback state validation; create vs link paths; verified flag set.
- Backend tests green; frontend typecheck/build.

## Rollback plan
- Feature-flag the Yandex button + endpoints; disable to revert. Additive.

## Risks
- Account-takeover via email linking — require care/verification.
- Redirect-URI misconfig — strict allowlist.

## Dependencies
- Owner-provisioned Yandex OAuth credentials (env).

## Do-not-do list
- ❌ Do not store OAuth secrets in the repo.
- ❌ Do not auto-link to an existing password account without a safe check.
- ❌ Do not implement in the same PR as email verification.
