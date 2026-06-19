# SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1

**Priority:** P0
**Source:** Recorded 2026-06-19 (PROD-ROLLOUT-FINALIZE-TELEGRAM-AI-BLOCK); reconfirmed by PLATFORM-READINESS-AUDIT-1
**Status:** DRAFT — not started
**Severity:** CI/security hygiene — not a runtime blocker for the current rollout, but auth-critical surface.

## Why this matters
The GitHub **Quality** job fails on `npm audit` with a HIGH-severity advisory involving **nodemailer**, which powers password-reset email (`backend/src/utils/email.ts` → `sendPasswordResetEmail()`). Password reset is an auth-critical path; an unpatched advisory there is a real risk, and the failing audit also blocks clean CI signal for every future PR.

## Current verified state
- `nodemailer` pinned at `^8.0.7` (backend `package.json`).
- Used only for password-reset email (`backend/src/utils/email.ts`).
- `npm audit fix --force` proposes `nodemailer@9.0.1` — a **BREAKING** major bump (must NOT be applied blindly).
- No dependency/lock changes were part of the 2026-06-19 Telegram AI block release (audited) — this is pre-existing CI noise, not introduced by the rollout.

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
- `npm audit` no longer reports the nodemailer HIGH advisory; Quality job passes.
- Password-reset email still sends successfully (verified).
- Backend build + tests pass.
- Change is isolated to dependency files (+ minimal code only if a breaking bump forced an API change).

## Tests / checks
- `npm audit --json` before/after — advisory gone.
- Backend `tsc -b` + full test suite green.
- Auth/email path: trigger forgot-password → confirm an email is produced/sent without error.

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
