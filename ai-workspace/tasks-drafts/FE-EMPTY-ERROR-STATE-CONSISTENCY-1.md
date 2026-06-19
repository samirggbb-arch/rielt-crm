# FE-EMPTY-ERROR-STATE-CONSISTENCY-1

**Priority:** P0
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
List pages have good empty/loading/error states, but create/edit modals don't consistently show submit-failure or per-field errors. A pilot who hits a failed save with no feedback assumes the product is broken.

## Current verified state
- Strong: `EmptyState`, `Skeleton`, `ErrorBoundary`, page-level error banners with retry.
- Weak: modals (clients/deals/properties/tasks/calendar) don't consistently render submit errors; some forms lack field-level error styling.

## Scope
- Consistent submit-error display + per-field validation errors across all create/edit modals.
- A shared form-error pattern reused by every modal.

## Out of scope
- New validation logic on the backend.
- Design-system Card refactor (FE-DESIGN-SYSTEM-CARD-1) — coordinate but separate.

## Implementation plan
1. Define a shared modal form-error pattern (top-level server error + field errors).
2. Apply to CreateDeal/CreateClient/CreateProperty/CreateTask/CreateEvent/ScheduleShowing modals.
3. Map backend error responses (and validation details) into field/top-level errors.

## Acceptance criteria
- Every create/edit modal shows a server-error message on failed submit and per-field errors where applicable.
- Submitting invalid data surfaces which field is wrong.

## Tests / checks
- Manual: force a failing submit in each modal → error shown; form not silently closed.
- Field validation error rendering verified.

## Rollback plan
- Frontend-only; revert per modal. No data impact.

## Risks
- Minor; UI only. Coordinate with API-ERROR-ENVELOPE-1 (P2) for cleaner error shapes later.

## Dependencies
- Benefits from API-ERROR-ENVELOPE-1 but not blocked by it.

## Do-not-do list
- ❌ Do not silently close modals on failure.
- ❌ Do not leak stack traces into the UI.
- ❌ Do not add backend/schema changes.
