# FE-STUB-PAGES-1

**Priority:** P0 (quick win)
**Source:** CRM-PLATFORM-STABILIZATION-PLAN-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Nav exposes pages that render "Coming Soon" placeholders. A pilot clicking into a dead page reads as an unfinished product. Hiding (or minimally implementing) them removes obvious demo embarrassment with near-zero risk.

## Current verified state
- `/app/reports`, `/app/help`, `/app/notifications` render `AppSectionPage` "Coming Soon" stubs but remain in navigation (sidebar/bottom-nav/more-sheet).

## Scope
- Either hide these entries from all navigation surfaces, or replace stubs with a minimal genuinely-useful state.
- Decide per page: hide (reports, notifications) vs minimal help content (help) — owner-confirmable.

## Out of scope
- Building full Reports/Notifications features.
- Design-system refactor (FE-DESIGN-SYSTEM-CARD-1).

## Implementation plan
1. Remove stub routes from sidebar, bottom-nav, and mobile more-sheet.
2. Keep routes resolvable (no 404) but not advertised, or replace with a tasteful minimal page.
3. Optionally add a short Help page with links (low effort).

## Acceptance criteria
- No "Coming Soon" page is reachable from any navigation surface.
- No dead-end or 404 if a URL is hit directly.

## Tests / checks
- Manual: scan sidebar/bottom-nav/more-sheet on desktop + mobile — no stub entries.
- Direct-URL check: graceful (redirect or minimal page), no 404.

## Rollback plan
- Frontend-only; restore nav entries. No data impact.

## Risks
- None material (UI only).

## Dependencies
- None.

## Do-not-do list
- ❌ Do not leave a reachable "Coming Soon".
- ❌ Do not introduce a 404 for existing URLs.
- ❌ Do not add backend/schema changes.
