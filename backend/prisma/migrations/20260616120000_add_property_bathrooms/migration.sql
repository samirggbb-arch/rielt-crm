-- PROPERTY-CREATE-EDIT-FLOW-AUDIT-1
-- Additive, non-destructive: add a dedicated nullable `bathrooms` column. The web
-- create/edit forms already collect this value and the detail/quick-view already render
-- it, but it was previously accepted by validation and then silently dropped (no column).
-- Nullable with no default — existing rows keep NULL (unknown), nothing is rewritten.

-- AlterTable
ALTER TABLE "properties" ADD COLUMN "bathrooms" INTEGER;
