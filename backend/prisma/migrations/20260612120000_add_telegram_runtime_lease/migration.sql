-- TELEGRAM-RUNTIME-LEASE-LOCK-1 — DB-backed single-active-runtime lease per bot/env.
-- Additive: a single CREATE TABLE + indexes (incl. one unique index on leaseKey).
-- No change to any existing table, no foreign keys, no relations. Non-destructive.

-- CreateTable
CREATE TABLE "telegram_runtime_leases" (
    "id" TEXT NOT NULL,
    "leaseKey" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "botUsername" TEXT,
    "botId" TEXT,
    "holderId" TEXT NOT NULL,
    "holderHostname" TEXT,
    "holderPid" TEXT,
    "holderStartedAt" TIMESTAMP(3),
    "acquiredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "renewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_runtime_leases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "telegram_runtime_leases_leaseKey_key" ON "telegram_runtime_leases"("leaseKey");

-- CreateIndex
CREATE INDEX "telegram_runtime_leases_expiresAt_idx" ON "telegram_runtime_leases"("expiresAt");

-- CreateIndex
CREATE INDEX "telegram_runtime_leases_status_expiresAt_idx" ON "telegram_runtime_leases"("status", "expiresAt");
