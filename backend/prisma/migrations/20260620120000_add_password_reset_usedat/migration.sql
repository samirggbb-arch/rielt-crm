-- AUTH-PASSWORD-RESET-AUDIT-AND-FIX-1 — single-use latch for password reset tokens.
--
-- Adds password_reset_tokens.usedAt (nullable). Non-destructive: one ADD COLUMN, no
-- existing column altered or dropped. NOTE: application code now stores the SHA-256 HASH
-- of the raw token in the existing `token` column (never the raw token). Any pre-existing
-- rows holding a raw token simply stop matching (incoming tokens are hashed before lookup)
-- and expire naturally / are cleared on the next reset request — no data migration needed.

-- AlterTable
ALTER TABLE "password_reset_tokens" ADD COLUMN "usedAt" TIMESTAMP(3);
