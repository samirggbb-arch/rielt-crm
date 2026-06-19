# AUTH-CLEANUP-SUPABASE-1

**Priority:** P2
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
The auth layer still carries a dual-path Supabase fallback behind `USE_SUPABASE_AUTH` (default-off, phased out). It's dead code on every auth path (register/login/forgot/reset/middleware), adding risk and review burden. Removing it simplifies and de-risks auth before deeper auth work.

## Current verified state
- `USE_SUPABASE_AUTH` default-off; Supabase config intentionally unset (`backend/src/utils/supabase.ts`).
- Every auth service branches `if (isSupabaseConfigured()) {...} else {Prisma+bcrypt}`.
- Prisma + bcrypt(12) is the live path; Supabase is untested dead code.

## Scope
- Remove the Supabase auth branches and the `USE_SUPABASE_AUTH` flag; keep the single Prisma+bcrypt path.
- Remove now-unused Supabase auth utils/env references.

## Out of scope
- Any change to the Prisma auth behavior/tokens.
- Refresh/revocation (AUTH-REFRESH-REVOCATION-1).
- Removing non-auth Supabase usage if any exists elsewhere (verify first).

## Implementation plan
1. Confirm no runtime depends on `USE_SUPABASE_AUTH=true` anywhere (staging + prod env).
2. Remove Supabase branches from register/login/forgot/reset/middleware.
3. Drop unused utils + env keys from `.env.example`.
4. Run full auth test suite.

## Acceptance criteria
- Single Prisma+bcrypt auth path; no `USE_SUPABASE_AUTH` references remain.
- All auth tests pass; login/signup/reset unchanged in behavior.

## Tests / checks
- Backend `tsc -b` + full test suite green.
- Manual auth smoke (login/signup/reset) on staging.

## Rollback plan
- Pure code removal; revert the PR to restore the fallback. No data/schema impact.

## Risks
- Touches all auth paths — staging-first; confirm prod env never sets the flag before removing.

## Dependencies
- Best done before or alongside AUTH-REFRESH-REVOCATION-1 to reduce surface.

## Do-not-do list
- ❌ Do not remove until confirming no env sets `USE_SUPABASE_AUTH=true`.
- ❌ Do not change Prisma auth behavior in this cleanup.
- ❌ Do not touch env/secrets in prod.
