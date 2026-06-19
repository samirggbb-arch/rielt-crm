# SMTP-HTTP-API-FALLBACK-1

**Priority:** P1 (fallback if SMTP egress can't be opened)
**Source:** TIMEWEB-SMTP-EGRESS-DNS-RUNBOOK-1 / AUTH-EMAIL-VERIFICATION-1 (2026-06-20)
**Status:** DRAFT — not started (do NOT implement without approval + provider decision)

## Why this matters
Transactional email currently fails with `ETIMEDOUT` because outbound SMTP (587/465) appears blocked from the Timeweb host. If Timeweb won't/can't open SMTP egress (or is slow), the robust alternative is a transactional email provider with an **HTTPS API on port 443** — which is never blocked by host SMTP egress policies. This unblocks email verification without depending on outbound SMTP ports.

## Why HTTPS/443 avoids the block
The block is on outbound SMTP ports (25/465/587). An API-based sender makes an ordinary **HTTPS request on 443** (the same port the app already uses for everything), so it bypasses the SMTP-port egress restriction entirely.

## Current verified state
- SMTP send is fire-and-forget + bounded timeouts (SMTP-SEND-HARDENING-1) → signup never blocks.
- `sendEmailVerificationEmail` / `sendPasswordResetEmail` live in `backend/src/utils/email.ts` and currently use nodemailer SMTP.
- Logging is secret-safe (no token, sanitized error code).

## Scope
- Introduce a **provider-agnostic email sender abstraction** in the email utility: pick transport by env (SMTP vs HTTPS-API) without changing call sites.
- Integrate ONE HTTPS-API provider (owner-selected) for verification + password-reset emails.
- Preserve: non-blocking signup (fire-and-forget), secret-safe logging (no token/secret), `isSmtpConfigured`-style readiness check generalized to "is email configured".
- Staging-first; real-inbox delivery test.

## Out of scope
- The DNS records (COMISIO-MAIL-DNS-SETUP-1) — provider supplies its own SPF/DKIM to add.
- Hardcoding a specific provider or any secret.

## Provider selection criteria (owner decides)
- HTTPS API over 443 (no SMTP ports needed).
- RU-friendly deliverability / data-residency posture (ties into 152-FZ — see LEGAL-152FZ-PRIVACY-1).
- Reasonable free/low tier for transactional volume.
- Provides SPF/DKIM records to configure for comisio.ru.

## Env contract (future; documented in .env.example, secrets only in env)
- `EMAIL_PROVIDER=smtp | <api_provider>` (default `smtp`; keeps current behavior).
- `EMAIL_API_KEY=` (secret; env only, never in repo/logs).
- `EMAIL_FROM=noreply@comisio.ru`.
- Keep existing `SMTP_*` for the SMTP path.

## Implementation plan
1. Refactor `email.ts` into a small sender interface: `sendEmail({to, subject, html})` with an SMTP impl (current) and an HTTPS-API impl, selected by `EMAIL_PROVIDER`.
2. Keep `sendEmailVerificationEmail` / `sendPasswordResetEmail` call signatures unchanged.
3. API impl: HTTPS POST with bounded timeout; never throws to the caller; sanitized error logging (no key/token).
4. Update `.env.example` (no real secrets).
5. Staging-first: set provider env on staging, send a real verification email, confirm delivery + SPF/DKIM pass.

## Acceptance criteria
- With `EMAIL_PROVIDER=<api>`, verification + reset emails send over HTTPS and arrive at a real inbox (Inbox, SPF/DKIM pass).
- Signup/resend remain non-blocking and fast regardless of provider/outcome.
- No API key/token/secret in logs; no raw verification token logged.
- `EMAIL_PROVIDER=smtp` preserves current behavior exactly.

## Tests / checks
- Source-scan/unit: provider selection by env; fire-and-forget preserved; sanitized logging.
- Staging: real-inbox delivery via the API provider.
- Backend build + full suite green.

## Rollback plan
- Provider selected by env; set `EMAIL_PROVIDER=smtp` to revert to the SMTP path. Code is additive (new transport), feature-flagged by env.

## Risks
- Vendor lock-in / cost — abstraction keeps it swappable.
- Data-residency (PII in email) — confirm provider posture (152-FZ).
- Leaking the API key — env only, never logged.

## Dependencies
- Chosen only if Timeweb SMTP egress unblock fails/slow (runbook).
- Pairs with COMISIO-MAIL-DNS-SETUP-1 (provider's SPF/DKIM).
- Coordinates with LEGAL-152FZ-PRIVACY-1 (cross-border/PII).

## Do-not-do list
- ❌ Do not hardcode a provider or any secret.
- ❌ Do not break non-blocking signup or secret-safe logging.
- ❌ Do not log API keys, tokens, or verification links.
- ❌ Do not enable the production email gate until real delivery is tested.
- ❌ Do not implement without owner approval + provider selection.
