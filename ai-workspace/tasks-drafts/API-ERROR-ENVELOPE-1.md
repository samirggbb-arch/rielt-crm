# API-ERROR-ENVELOPE-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19); overlaps existing BL-191
**Status:** DRAFT — not started

## Why this matters
API error responses come in three inconsistent shapes (`{error}`, `{error,code}`, `{error,code,details}`). Inconsistent error contracts make frontend handling brittle, complicate client integrations, and produce uneven UX (some errors are coded/actionable, others are bare strings). Standardizing one envelope improves reliability and future API consumers.

## Current verified state
- Helpers exist: `respondError()` + `respondValidationError()` (`backend/src/utils/respond-error.ts`).
- Global error middleware returns `{ error: 'Внутренняя ошибка сервера' }` (`error.middleware.ts`).
- Adoption is partial — `tasks.controller` uses helpers consistently; many routes still return bare `{ error }`.
- Tracked as in-progress work BL-191 in the existing backlog.

## Scope
- Standardize on a single error envelope (`{ error, code, details? }`) across all routes.
- Roll out `respondError`/`respondValidationError` everywhere; align the global middleware.
- Document the error contract for frontend/clients.

## Out of scope
- Changing HTTP status semantics where already correct.
- Frontend error-handling rewrite beyond consuming the standardized shape.
- New validation logic (validators exist; this is about response shape).

## Implementation plan
1. Finalize the canonical envelope + a documented `code` enum/list.
2. Roll out helpers route-by-route; align global error middleware to the same shape.
3. Add a contract test asserting the envelope shape on representative success/error paths.
4. Update frontend error handling to rely on `code` where useful.

## Acceptance criteria
- All routes return the standardized envelope on error.
- A contract test enforces the shape and prevents regressions.
- Error contract is documented.

## Tests / checks
- Contract test scanning representative error responses for the standard shape.
- Backend `tsc -b` + test suite green.

## Rollback plan
- Incremental, route-by-route; revert individual routes if a client breaks. Additive helpers; no data impact.

## Risks
- Frontend assumptions on old shapes break — coordinate the rollout + update consumers.
- Leaking internal details in `details` — keep `details` sanitized (no stack traces/PII).

## Dependencies
- Overlaps BL-191 (reconcile / treat as the same effort).

## Do-not-do list
- ❌ Do not leak stack traces or PII in `details`.
- ❌ Do not change correct HTTP statuses while reshaping bodies.
- ❌ Do not do a single big-bang rewrite — roll out incrementally with tests.
