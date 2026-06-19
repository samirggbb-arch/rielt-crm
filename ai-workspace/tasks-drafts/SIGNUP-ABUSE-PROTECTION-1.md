# SIGNUP-ABUSE-PROTECTION-1

**Priority:** P2
**Source:** Follow-up from AUTH-EMAIL-VERIFICATION-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Email verification reduces fake accounts but doesn't stop automated signup abuse, disposable-domain spam, or email-send amplification. Before broad self-service marketing, add layered abuse protection so trial-credit and email-send costs aren't drained.

## Current verified state
- Rate limits: global 300/15m; auth 5/15m on login/signup/telegram-miniapp; verification resend 5/15m + per-user cooldown (AUTH-EMAIL-VERIFICATION-1).
- bcrypt(12); unified INVALID_CREDENTIALS (no enumeration).
- No captcha, no disposable-domain blocking, no per-IP signup throttle beyond the auth limiter.

## Scope
- Evaluate + add proportionate protections: captcha (e.g. on signup), disposable-email-domain blocking, stricter per-IP/per-fingerprint signup throttling, and trial-credit abuse guards.
- Keep UX friction low for legitimate users.

## Out of scope
- Phone/OAuth auth (separate tasks).
- Payment fraud (post-payment-integration concern).

## Implementation plan
1. Add disposable-domain blocklist check on signup (trivial, allowlist-friendly) — owner-approved list.
2. Add captcha to signup if abuse is observed (only if a provider is approved; none present today).
3. Tighten signup throttling (per-IP) beyond the shared auth limiter.
4. Guard trial provisioning against rapid re-signup churn.
5. Log abuse signals (no PII) for monitoring.

## Acceptance criteria
- Disposable domains are rejected at signup with a clear message.
- Abuse throttling demonstrably limits rapid automated signups.
- No added friction for normal users (captcha only if enabled).

## Tests / checks
- Disposable-domain rejection; throttle behavior; no enumeration introduced.
- Backend tests green.

## Rollback plan
- Feature-flag each protection; disable to revert. Additive.

## Risks
- Over-blocking legitimate users (false positives) — keep lists conservative + overridable.
- Captcha provider adds a dependency — only with approval.

## Dependencies
- Captcha provider (if used) — owner approval.
- Coordinates with OPS-MONITORING-ALERTING-1 (abuse signals).

## Do-not-do list
- ❌ Do not add a captcha provider without approval.
- ❌ Do not introduce account enumeration.
- ❌ Do not block broadly without an override path.
