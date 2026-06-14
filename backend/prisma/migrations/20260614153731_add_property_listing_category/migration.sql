-- PROPERTY-LISTING-CATEGORY-PERSISTENCE-1
-- Additive, non-destructive: add a dedicated listing_category column and backfill so
-- existing rows keep the same category they were previously DERIVED from `type`
-- (commercial -> commercial; everything else -> residential). `rent` is now persistable.

-- AlterTable
ALTER TABLE "properties" ADD COLUMN "listing_category" TEXT NOT NULL DEFAULT 'residential';

-- Backfill: preserve current derived behavior for existing commercial rows.
UPDATE "properties" SET "listing_category" = 'commercial' WHERE "type" = 'commercial';
