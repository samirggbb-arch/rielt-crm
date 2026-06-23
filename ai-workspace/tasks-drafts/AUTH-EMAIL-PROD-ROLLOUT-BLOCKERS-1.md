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

### 1. Cloudflare mail DNS — ✅ MX/SPF/DMARC PUBLISHED · ⏳ DKIM open — `COMISIO-MAIL-DNS-SETUP-1`
- comisio.ru authoritative NS = **Cloudflare** (`brenna.ns.cloudflare.com`, `gordon.ns.cloudflare.com`).
- **Published & verified 2026-06-23** (authoritative NS + 1.1.1.1 + 8.8.8.8, all consistent):
  - **MX ✅** `10 mx1.timeweb.ru`, `20 mx2.timeweb.ru`
  - **SPF ✅ valid** `v=spf1 include:_spf.timeweb.ru ~all` (the include resolves and chains to `_spf1..4.timeweb.ru`; the earlier "does not resolve" note was wrong and is superseded)
  - **DMARC ✅** `v=DMARC1; p=none`
- **DKIM ⏳ still open** — no selector published. Copy exact selector+key from the Timeweb panel into Cloudflare; improves Gmail/Yandex inbox placement + DMARC alignment.
- Net: SPF=pass is now achievable; without DKIM, some providers may still spam-folder — so DKIM + real-provider delivery confirmation remain before broad prod use.

### 2. nodemailer HIGH advisory unresolved — `SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1`
- `npm audit --omit=dev` fails: `nodemailer@8.0.11` (direct backend dep), advisory `GHSA-p6gq-j5cr-w38f` (HIGH; raw-option bypass → arbitrary file read / SSRF). Patch = `nodemailer@9.0.1` (breaking).
- Reds the Quality workflow; auth-critical email surface. Fix in an isolated PR (no `--force`), re-test verification + reset sends.

### 3. Real-provider inbox delivery not confirmed
- Actual delivery to **Gmail / Yandex / Mail.ru** has NOT been verified (only temp-mailbox observation). Must confirm **after** the Cloudflare DNS is published — check the message lands in Inbox with SPF + DKIM **pass** in headers.

## Production go/no-go
🔴 **NO-GO** for `EMAIL_VERIFICATION_REQUIRED=true` in production until #1, #2, #3 are all green.

## Recommended sequence (updated 2026-06-23 — MX/SPF/DMARC now published)
1. **Add DKIM** from the Timeweb panel into Cloudflare (if available) → improves inbox placement + DMARC alignment.
2. **Real-provider delivery smoke** — verification + reset emails to **Gmail**, **Yandex**, and **Mail.ru** (if available); confirm Inbox + SPF (and DKIM, once added) **pass** in headers.
3. **Resolve nodemailer HIGH advisory** (#2) → Quality green.
4. **Final staging readiness audit** (re-run the full auth/email smoke).
5. **`dev → main`** fast-forward — additive migrations only; ships with `EMAIL_VERIFICATION_REQUIRED=false` → no user-facing change.
6. **Prod deploy + smoke with the gate OFF** (existing users backfilled verified).
7. **Only after a successful prod smoke**, enable `EMAIL_VERIFICATION_REQUIRED=true`.

## Do-not-do
- ❌ Do not enable the prod email gate before #1–#3 clear.
- ❌ Do not add mail DNS anywhere but Cloudflare for comisio.ru.
- ❌ Do not `npm audit fix --force`.
- ❌ Do not touch production until the sequence above.
