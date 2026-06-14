# Property listing category persistence — QA (PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 / BL-174)

**Status:** ✅ implemented on `dev` (owner-approved additive migration). Backend-only; **no frontend change**.

## Discovery / root cause
The `listingCategory` contract (`residential | rent | commercial`) existed everywhere — frontend types/tabs/
create-modal selector, backend Zod/validator request+response — **but there was no DB column.** `createProperty`/
`updateProperty` dropped it; `mapProperty` *derived* it from `type` (`commercial → commercial`, else `residential`);
`rent` was structurally unrepresentable (the list filter used a `__rent_not_persisted__` sentinel → empty by design).
So any category on a non-commercial property (especially `rent`) was lost on reload. This is Case C — schema gap.

## What changed (backend only)
- **Prisma:** `Property.listingCategory String @default("residential") @map("listing_category")`.
- **Migration (additive, non-destructive):** `backend/prisma/migrations/20260614153731_add_property_listing_category/migration.sql`
  - `ALTER TABLE "properties" ADD COLUMN "listing_category" TEXT NOT NULL DEFAULT 'residential';`
  - backfill: `UPDATE "properties" SET "listing_category" = 'commercial' WHERE "type" = 'commercial';` (preserves the old derived result for existing rows → no regression).
- **Service (`properties.service.ts`):**
  - `createProperty` writes `listingCategory: input.listingCategory`.
  - `updateProperty` sets it when present in the body.
  - `mapProperty` reads the persisted `row.listingCategory` (removed the `type`-derived heuristic).
  - `listProperties` filters `where.listingCategory = listingCategory` (removed the `type`-mapping + `__rent_not_persisted__` sentinel + the `!type &&` gating). `type` and `listingCategory` are now independent filters.

## API contract
Unchanged — `listingCategory` was already in the request (`validateCreate/UpdatePropertyBody`) and response (`mapProperty`). Now actually persisted. **No frontend change needed** (types, `CATEGORY_CONFIG` tabs, create selector, category filter already exist; the rent tab now returns real data).

## Migration applied?
**Not applied to any DB by this task** (hand-authored migration + `prisma generate` only — no `migrate dev`/`deploy` run, to avoid any DB-target/destructive risk).
- **Dev DB:** must apply once — `cd backend && npx prisma migrate deploy` (or `migrate dev`) against the dev `DATABASE_URL`. The committed code reads/writes `listing_category`, so the column must exist before the dev server runs.
- **Prod:** the production app image runs `prisma migrate deploy` on container startup (Dockerfile CMD), so it applies automatically on the next **separate** prod rollout (not done here).

## Checks
- `npm --prefix backend run build` → clean.
- `npm --prefix backend test` → **1941 / 1941** (was 1940; replaced 4 stale `type`-derived tests with 5 persisted-column + persistence tests).
- Frontend not changed → frontend build not required.
- `git diff --check` → clean.

## Manual QA (by code/contract inspection)
1. Create property with `listingCategory='rent'` → persisted to `listing_category`, returned by detail/list. ✓
2. Edit category `residential → commercial` → `updateProperty` writes it; reload reflects it. ✓
3. List filter `listingCategory=rent` → `where.listingCategory='rent'` returns rent rows (no more empty-by-design). ✓
4. Existing rows: commercial-type → backfilled `commercial`; others → `residential` (matches prior derived behavior). ✓
5. Page reload no longer loses category (real column). ✓
> Behavioral DB run pending the dev-DB migration apply (above); source-scan contract tests cover the wiring.

## Also fixed (fallout from `fb4bc57`)
`backend/test/task-create-modal.contract.test.ts` asserted DashboardLayout imports `showToast`, but TASK-CREATE-MODAL-DASHBOARD-PARITY-1 (`fb4bc57`) correctly removed it (panel owns inline error). That backend source-scan test had been red since `fb4bc57` (a frontend-only commit where backend tests weren't run). Updated the assertion to the new parity behavior — suite is green again.

## Follow-up / debt
- **Apply the dev-DB migration** before running the dev backend server (one-time `prisma migrate deploy`).
- **Prod rollout** is a separate, owner-gated block (the container auto-applies on deploy).
- Optional: a frontend pass to confirm the create-modal default category + rent-tab counts now reflect persisted data (no code change expected).
