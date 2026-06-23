# SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1

**Priority:** P0
**Source:** Recorded 2026-06-19 (PROD-ROLLOUT-FINALIZE-TELEGRAM-AI-BLOCK); reconfirmed by PLATFORM-READINESS-AUDIT-1
**Status:** DRAFT — not started
**Severity:** CI/security hygiene — not a runtime blocker for the current rollout, but auth-critical surface.

## Why this matters
The GitHub **Quality** job fails on `npm audit --omit=dev` with a HIGH-severity advisory in **nodemailer**, which now powers **both email verification AND password-reset** email (`backend/src/utils/email.ts`). Since AUTH-EMAIL-VERIFICATION-1 + the password-reset hardening, these are live, auth-critical send paths — so the advisory is more pressing than when first recorded. The failing audit also reds CI for every dev/main push.

## Current verified state (re-confirmed 2026-06-23 by reproducing the CI command locally)
- Installed: **`nodemailer@8.0.11`** — a **direct** backend prod dependency (`backend → nodemailer`); not transitive.
- `npm audit --omit=dev` → **1 high severity vulnerability**:
  - **Advisory:** `GHSA-p6gq-j5cr-w38f` — *"Message-level `raw` option bypasses `disableFileAccess`/`disableUrlAccess`, enabling arbitrary file read and full-response SSRF in the delivered message."*
  - **Affected:** `nodemailer <= 9.0.0`. **Patched:** `nodemailer@9.0.1` (a **major / potentially breaking** bump).
- `npm audit fix --force` proposes `nodemailer@9.0.1` — **must NOT be applied blindly**.
- Pre-existing CI noise — **not** introduced by the auth/email commits (the auth work didn't change dependencies).
- Note: the project does **not** use nodemailer's message-level `raw` option, so practical exposure is low — but it still reds CI and is an auth-critical surface, so resolve it.

## Scope
- Determine the exact advisory (ID, severity, affected/patched ranges) and whether nodemailer is direct or transitive.
- Apply the **minimal safe fix** that resolves the advisory while preserving password-reset email functionality.
- Land it as an **isolated PR with tests**, separate from any feature work.

## Out of scope
- Migrating to a different email provider/library.
- Broader dependency-tree upgrades unrelated to this advisory.
- Bundling with feature changes.

## Implementation plan
1. `npm audit --json` — capture exact advisory ID, severity, affected version range, and recommended patched version.
2. `npm ls nodemailer` — determine direct vs transitive and the full dependency chain.
3. Decide minimal fix:
   - **transitive:** bump the parent dep, or add a constrained `overrides` for the patched range.
   - **direct:** take the smallest non-breaking patched version; only accept the major bump if the advisory has no patch in the 8.x line AND a full test pass confirms the email path still works.
4. Update `package.json` + root `package-lock.json` together (lockfile must stay in sync).
5. Run backend build (`tsc -b`) + test suite + the email/auth-affected suites.
6. Manually verify password-reset email still sends (staging SMTP or a captured transport).
7. Open an isolated PR for clean review/rollback.

## Acceptance criteria
- `npm audit --omit=dev` no longer reports the nodemailer HIGH advisory; **Quality workflow green**.
- Backend build + full test suite pass.
- **Staging smoke (dev branch, isolated):**
  - Email **verification** send still works end-to-end.
  - **Password-reset** send still works end-to-end.
  - SMTP to Timeweb still works on **587** (and 465 if used) — `secure` derivation unchanged.
  - No secrets/tokens/links logged (the SMTP-SEND-HARDENING-1 invariants still hold).
- Change is isolated to dependency files (+ minimal `email.ts` change only if the 9.x API forced one).
- Production untouched until staging is green.

## Tests / checks
- `npm audit --omit=dev` before/after — advisory gone (`GHSA-p6gq-j5cr-w38f`).
- Backend `tsc -b` + full test suite green.
- Staging: trigger signup (verification email) + forgot-password (reset email) → both send without error; SMTP-hardening tests still pass.

## Rollback plan
- Revert the single dependency PR (restores `nodemailer@^8.0.7` + prior lockfile). No data/runtime state involved.

## Risks
- Major version (9.x) API changes break the send call — mitigate with the manual email verification step and isolated PR.
- Lockfile drift if `package.json` and `package-lock.json` aren't committed together — commit both.

## Dependencies
- None (isolated). Should NOT be bundled with other tasks.

## Do-not-do list
- ❌ Do not run `npm audit fix --force`.
- ❌ Do not bundle this with feature work.
- ❌ Do not break or remove password-reset email functionality.
- ❌ Do not update `package.json` without the matching `package-lock.json`.
