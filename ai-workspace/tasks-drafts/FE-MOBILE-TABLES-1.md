# FE-MOBILE-TABLES-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
Realtors work primarily on phones. Several list/table views aren't mobile-optimized: kanban horizontal-scroll is only hinted for the `rent` pipeline, and deals/tasks/showings tables render full columns with no mobile card fallback, causing clipped/hard-to-read data on small screens.

## Current verified state
- Deals kanban shows a horizontal-scroll hint only when `pipelineFilter === 'rent'` (`DealsKanbanPage.tsx`); sales/commercial have no hint.
- Showings tab and tasks list use desktop tables without a mobile card alternative.
- Dashboard block drag-reorder is desktop-only (explicitly noted in UI), acceptable as-is.
- Mobile nav (BottomNav + MobileMoreSheet) works; the gap is content tables.

## Scope
- Provide mobile-friendly rendering (card view or responsive layout) for deals list/table, tasks, and showings.
- Show the kanban horizontal-scroll hint for all pipeline types (or auto-adapt columns).
- Verify settings 7-tab bar doesn't overflow on mobile.

## Out of scope
- Mobile drag-reorder of dashboard blocks (accepted limitation).
- Design-system card unification (FE-DESIGN-SYSTEM-CARD-1) — coordinate but separate.
- Backend changes.

## Implementation plan
1. Add responsive card rendering for the table-based lists at mobile breakpoints (reuse existing list patterns like properties grid).
2. Generalize the kanban scroll hint to all pipelines or collapse columns gracefully.
3. Audit settings tabs at small widths; switch to scrollable tabs or a selector if cramped.

## Acceptance criteria
- Deals/tasks/showings are readable and usable on a phone (no clipped columns).
- Kanban scroll affordance is present for all pipelines.
- Settings tabs are reachable on mobile without overflow.

## Tests / checks
- Manual responsive check at common mobile widths (and ideally real device — see REAL-DEVICE-QA follow-up).
- Verify no layout regression on desktop.

## Rollback plan
- Frontend-only, additive responsive variants; revert by removing them. No data impact.

## Risks
- Divergent mobile/desktop renderings drift over time — share components where possible.

## Dependencies
- Coordinates with FE-DESIGN-SYSTEM-CARD-1 (shared Card reduces duplication).

## Do-not-do list
- ❌ Do not change data/query behavior.
- ❌ Do not regress desktop layouts.
- ❌ Do not add backend/schema changes.
