# AUTH-EMAIL-PROD-ROLLOUT-BLOCKERS-1

**Priority:** P0 (gating the production email-verification gate)
**Source:** FINAL-AUTH-EMAIL-STAGING-SMOKE-AND-QUALITY-INSPECT-1 (2026-06-23)
**Status:** TRACKING — blockers open. Production untouched at `main=034590d`; prod email gate **OFF**.

## What's DONE (staging-validated)
- Email verification (flag-gated), Settings email-status CTA, hardened password reset (hashed/single-use/45-min tokens, neutral + rate-limited), verify-pending recovery UX — **all live on staging** (`origin/dev`).
- SMTP sending works after Timeweb egress unblock + the `SMTP_PASS` naming fix.
- Signup is non-blocking; forgot-password is neutral + fast (confirmed 2026-06-23).
- Backend `tsc -b` + 2158-test suite green; frontend typecheck/build green.

## OPEN BLOCKERS (all must clear before enabling the prod gate)

### 1. Cloudflare mail DNS not published — `COMISIO-MAIL-DNS-SETUP-1`
- comisio.ru authoritative NS = **Cloudflare** (`brenna.ns.cloudflare.com`, `gordon.ns.cloudflare.com`).
- **MX / SPF / DKIM / DMARC are all absent** in public DNS (re-confirmed 2026-06-22 via 1.1.1.1 + 8.8.8.8).
- Records must be added **in Cloudflare** (Coolify DNS won't publish). SPF: copy EXACT from Timeweb (NOT `_spf.timeweb.ru` — it doesn't resolve; Timeweb uses `_spf1..4.timeweb.ru`). MX: `10 mx1.timeweb.ru`, `20 mx2.timeweb.ru`. DMARC start `p=none`.
- Without SPF+DKIM, verification/reset emails will be spam-filtered or rejected → new-user lockout risk.

### 2. nodemailer HIGH advisory unresolved — `SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1`
- `npm audit --omit=dev` fails: `nodemailer@8.0.11` (direct backend dep), advisory `GHSA-p6gq-j5cr-w38f` (HIGH; raw-option bypass → arbitrary file read / SSRF). Patch = `nodemailer@9.0.1` (breaking).
- Reds the Quality workflow; auth-critical email surface. Fix in an isolated PR (no `--force`), re-test verification + reset sends.

### 3. Real-provider inbox delivery not confirmed
- Actual delivery to **Gmail / Yandex / Mail.ru** has NOT been verified (only temp-mailbox observation). Must confirm **after** the Cloudflare DNS is published — check the message lands in Inbox with SPF + DKIM **pass** in headers.

## Production go/no-go
🔴 **NO-GO** for `EMAIL_VERIFICATION_REQUIRED=true` in production until #1, #2, #3 are all green.

## Recommended sequence
1. Resolve nodemailer (#2) → Quality green.
2. Publish Cloudflare mail DNS (#1) → `dig` shows MX/SPF/DKIM/DMARC.
3. Confirm real Gmail/Yandex delivery + SPF/DKIM pass (#3).
4. (Code) `dev → main` fast-forward — additive migrations only; gate ships **OFF** → no user-facing change.
5. Prod deploy + smoke with gate **OFF** (existing users backfilled verified).
6. **Only then** enable the prod gate.

## Do-not-do
- ❌ Do not enable the prod email gate before #1–#3 clear.
- ❌ Do not add mail DNS anywhere but Cloudflare for comisio.ru.
- ❌ Do not `npm audit fix --force`.
- ❌ Do not touch production until the sequence above.
