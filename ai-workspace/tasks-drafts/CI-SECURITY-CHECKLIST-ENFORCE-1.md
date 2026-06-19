# CI-SECURITY-CHECKLIST-ENFORCE-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
A comprehensive pre-merge security checklist exists (`ai-workspace/security/pre-main-security-checklist.md`) but is **manual only** — nothing in CI blocks a merge that skips it. Past incidents (lockfile drift, `tsc -b` vs `--noEmit`, cookieParser order, feedToken leak, IDOR) are exactly the class of regressions automated gates catch. Automating the mechanical checks reduces reliance on memory before each main merge.

## Current verified state
- `pre-main-security-checklist.md` defines 5 blocks (git state, build, tests, security review, QA prompt) + an incident-history table.
- CI: `.github/workflows/deploy.yml` (deploy) + `telegram-bot-image.yml` (bot image build); a Quality job runs `npm audit` (currently failing on nodemailer — see SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1).
- No branch-protection-enforced checklist; no automated gate for the mechanical items.

## Scope
- Automate the mechanically-checkable checklist items in CI as merge-blocking checks:
  - lockfile in sync (`npm ci` clean), `tsc -b` build, lint zero-errors, test suite green.
  - migrations present when schema changes; no `.env`/secrets/keys staged.
  - `npm audit` gate (once nodemailer is resolved).
- Add branch protection requiring these checks before merge to `main`.
- Keep human-judgment items (security review, QA prompt) as a documented manual gate / PR template.

## Out of scope
- Replacing human security review with automation (judgment items stay manual).
- Resolving the nodemailer advisory (SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1).
- Changing deploy mechanics.

## Implementation plan
1. Add a CI workflow running: `npm ci` (lockfile sync), `tsc -b`, lint, tests; fail on any error.
2. Add a check for schema-change-without-migration and for staged secret patterns (`.env`, `.key`, keys).
3. Add the `npm audit` gate (enable after nodemailer fix).
4. Configure branch protection on `main` to require these checks.
5. Add a PR template enumerating the manual judgment items.

## Acceptance criteria
- A PR that breaks build/lint/tests/lockfile cannot merge to `main`.
- Schema change without a migration is flagged.
- Staged secret patterns are flagged.
- Manual judgment items are present in the PR template.

## Tests / checks
- Open a PR that intentionally breaks each gate → merge blocked.
- Clean PR → all checks pass.

## Rollback plan
- CI/config only; disable the required checks / branch protection to revert. No code or data impact.

## Risks
- False positives blocking legitimate merges — tune patterns; allow documented overrides for true exceptions.
- Slower CI — keep checks reasonably fast.

## Dependencies
- `npm audit` gate depends on SECURITY-DEPENDENCY-AUDIT-NODEMAILER-1 (so CI isn't red from day one).

## Do-not-do list
- ❌ Do not automate away human security review.
- ❌ Do not enable the `npm audit` gate before the nodemailer advisory is fixed.
- ❌ Do not weaken existing deploy safety.
- ❌ Do not print secrets in CI logs while scanning for them.
