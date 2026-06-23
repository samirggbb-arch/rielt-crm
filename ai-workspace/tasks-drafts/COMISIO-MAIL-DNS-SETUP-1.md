# COMISIO-MAIL-DNS-SETUP-1

**Priority:** P0 (blocks production email verification)
**Source:** TIMEWEB-SMTP-EGRESS-DNS-RUNBOOK-1 / AUTH-EMAIL-VERIFICATION-1 (2026-06-20)
**Status:** DRAFT — not started (owner/registrar action)

## Why this matters
`comisio.ru` currently has **no MX, SPF, DKIM, or DMARC** records. Even once SMTP sending works, transactional emails from `noreply@comisio.ru` (email verification, password reset) will be **spam-filtered or outright rejected** by receivers without SPF + DKIM. This is a hard prerequisite for enabling the production email-verification gate, and is independent of the current `ETIMEDOUT` egress issue.

## Current verified state
- `comisio.ru` A = `217.18.60.125`; **MX: none · SPF: none · DKIM: none · DMARC: none** (public DNS checks, 2026-06-20 and re-confirmed 2026-06-22 via 1.1.1.1 + 8.8.8.8).
- Sender address: `noreply@comisio.ru`; SMTP host `smtp.timeweb.ru` (Timeweb mail).
- ETIMEDOUT sending issue is tracked separately (egress) — see runbook; DNS does not affect it.

## ✅ Update 2026-06-23 — Cloudflare mail DNS PUBLISHED & verified
DNS is managed at **Cloudflare** (`brenna.ns.cloudflare.com`, `gordon.ns.cloudflare.com`) — records must be added there (Coolify DNS won't publish). Records are now **public and propagated**, verified via **authoritative Cloudflare NS (`brenna`) + `1.1.1.1` + `8.8.8.8`** (all consistent), per VERIFY-CLOUDFLARE-MAIL-DNS-PUBLIC-1:
- **MX — ✅ published:** `10 mx1.timeweb.ru`, `20 mx2.timeweb.ru`.
- **SPF — ✅ published & valid:** `v=spf1 include:_spf.timeweb.ru ~all`.
- **DMARC — ✅ published:** `_dmarc.comisio.ru` = `v=DMARC1; p=none`.
- **DKIM — ⏳ not configured** (no selector found). Deliverability improvement — see below; not blocking this propagation check.

### SPF note — earlier warning SUPERSEDED
A prior note claimed `include:_spf.timeweb.ru` "does not resolve." **That was incorrect.** Public verification confirmed `_spf.timeweb.ru` **does resolve** — it is a TXT record that chains to Timeweb's SPF blocks:
`v=spf1 include:_spf1.timeweb.ru include:_spf2.timeweb.ru include:_spf3.timeweb.ru include:_spf4.timeweb.ru ~all`.
So the current published value `v=spf1 include:_spf.timeweb.ru ~all` is **valid and correct**. (General guidance still stands: when in doubt, copy the exact SPF from the Timeweb panel — but no change is needed.)

### DKIM (remaining)
Copy the EXACT selector + key from the Timeweb mail panel (record `<selector>._domainkey.comisio.ru`) and publish it in **Cloudflare**. DKIM strongly improves inbox placement (esp. Gmail) and DMARC alignment; recommended before broad prod use.

## Scope
Configure comisio.ru mail DNS for reliable transactional delivery, using EXACT values from the Timeweb mail panel:
- **MX** — only if comisio.ru should also *receive* mail (e.g. for `postmaster@`/replies). Send-only still requires SPF/DKIM.
- **SPF (TXT @ comisio.ru)** — Timeweb's exact SPF include (typically `v=spf1 include:<timeweb-spf-domain> ~all`).
- **DKIM (TXT)** — Timeweb's exact selector + public key (record `<selector>._domainkey.comisio.ru`).
- **DMARC (TXT @ `_dmarc.comisio.ru`)** — safe initial monitoring policy:
  `v=DMARC1; p=none; rua=mailto:postmaster@comisio.ru`
  (create `postmaster@comisio.ru`, or omit `rua` initially).

## Out of scope
- SMTP egress unblock (runbook / Timeweb support).
- HTTPS-API provider integration (SMTP-HTTP-API-FALLBACK-1) — if that path is chosen, SPF/DKIM values come from THAT provider instead of Timeweb.
- Any product code change.

## Implementation plan (owner/registrar)
1. In the Timeweb mail panel, locate the exact **SPF** and **DKIM** records for `comisio.ru` (selector + value).
2. Add in **Cloudflare** (the authoritative DNS for comisio.ru): MX (`10 mx1.timeweb.ru`, `20 mx2.timeweb.ru`), SPF TXT, DKIM TXT, DMARC TXT. (Records added in Coolify DNS will NOT publish — Cloudflare is authoritative.)
3. Create `postmaster@comisio.ru` (for DMARC `rua` + role-account hygiene) or omit `rua`.
4. Wait for propagation; verify (below).
5. Tighten DMARC later (`p=quarantine` → `p=reject`) after monitoring reports look clean.

## Acceptance criteria
- `dig TXT comisio.ru` shows the Timeweb SPF include.
- `dig TXT <selector>._domainkey.comisio.ru` shows the DKIM key.
- `dig TXT _dmarc.comisio.ru` shows `v=DMARC1; p=none; ...`.
- A real test email from `noreply@comisio.ru` lands in **Inbox** (not Spam) at Gmail/Yandex/Mail.ru with SPF=pass and DKIM=pass (check "Show original"/headers).

## Tests / checks
- Post-propagation `dig` for SPF/DKIM/DMARC (+ MX if added).
- Send a real verification email to Gmail + Yandex + Mail.ru; confirm Inbox + SPF/DKIM pass in headers.

## Rollback plan
- DNS-only; remove/revert the added records. No app/data impact.

## Risks
- Inventing/guessing Timeweb SPF/DKIM values → auth failures. **Always copy exact values from Timeweb.**
- Too-strict DMARC (`p=reject`) before validation → legit mail dropped. Start `p=none`.

## Dependencies
- Pairs with the egress fix (runbook) or the HTTPS-API fallback (provider supplies its own SPF/DKIM).
- Blocks: production enablement of `EMAIL_VERIFICATION_REQUIRED`.

## Do-not-do list
- ❌ Do not invent Timeweb MX/SPF/DKIM values — copy exact from the panel.
- ❌ Do not start DMARC at `p=reject`.
- ❌ Do not enable the production email gate until SPF+DKIM verified AND sending works.
- ❌ No product code/schema/env changes in this task.
