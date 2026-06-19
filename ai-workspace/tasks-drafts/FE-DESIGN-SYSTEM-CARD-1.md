# FE-DESIGN-SYSTEM-CARD-1

**Priority:** P2
**Source:** PLATFORM-READINESS-AUDIT-1 (2026-06-19)
**Status:** DRAFT — not started

## Why this matters
The UI has multiple parallel card/badge systems (`dash-liquid-card`, `cl-card`, `dk-deal-card`, plus several badge classes) that look similar but are implemented separately. This duplication makes consistent spacing/shadows hard, slows new screens, and blocks global theming. A shared `Card`/`StatusBadge` improves consistency and maintainability.

## Current verified state
- Duplicated card classes across pages: `dash-liquid-card` (dashboard), `cl-card` (clients), `dk-deal-card` (deals), etc.
- Multiple badge systems (`cl-badge-hot`, `dk-badge-prob`, `tk-badge-status-done`, …); a `StatusBadge` exists in `components/comisio` but isn't used everywhere.
- Shared primitives exist (`components/ui`, `components/comisio`, `styles/primitives.css`, `tokens.css`) — good base to consolidate onto.

## Scope
- Introduce/standardize a shared `Card` component and adopt the existing `StatusBadge` across feature screens.
- Migrate the duplicated per-page card/badge classes to the shared components incrementally.
- Keep visual output equivalent (refactor, not redesign).

## Out of scope
- Visual redesign / new theme.
- Mobile table work (FE-MOBILE-TABLES-1) beyond shared-card reuse.
- Backend changes.

## Implementation plan
1. Define the shared `Card` API (padding/shadow/variants) from the most common existing patterns.
2. Adopt the existing `StatusBadge` (extend variants as needed) and replace ad-hoc badge classes.
3. Migrate page-by-page (dashboard, clients, deals, properties, tasks), verifying visual parity each step.
4. Remove dead CSS classes once unused.

## Acceptance criteria
- Feature screens use the shared `Card`/`StatusBadge`.
- Visual output is equivalent to before (no regressions).
- Duplicated card/badge CSS is reduced/removed.

## Tests / checks
- Visual diff per migrated screen (desktop + mobile).
- Confirm no orphaned/dead CSS remains for migrated patterns.

## Rollback plan
- Incremental, per-screen migration; revert individual screens if a regression appears. Frontend-only, no data impact.

## Risks
- Subtle visual drift during migration — migrate incrementally with parity checks.
- Over-abstracting the Card API — keep variants minimal.

## Dependencies
- Complements FE-MOBILE-TABLES-1.

## Do-not-do list
- ❌ Do not redesign the look as part of this refactor.
- ❌ Do not migrate everything in one massive PR — go screen-by-screen.
- ❌ Do not add backend/schema changes.
