-- ADMIN-AI-PROVIDER-CONTROL-1 — admin-managed AI provider/model/cost/limit selection per
-- use-case. Additive: a single CREATE TABLE + 2 indexes. No change to any existing table,
-- no column alterations, no relations added to existing models. Non-destructive.
-- SECRETS are NOT stored here — only the provider/model SELECTION + cost/limits + diagnostics.

-- CreateTable
CREATE TABLE "ai_provider_configs" (
    "id" TEXT NOT NULL,
    "useCase" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "fallbackProvider" TEXT,
    "pricePerMinuteUsd" DECIMAL(10,6),
    "priceInputPer1MUsd" DECIMAL(10,4),
    "priceOutputPer1MUsd" DECIMAL(10,4),
    "usdRubRate" DECIMAL(10,4),
    "maxDurationSec" INTEGER,
    "maxBytes" INTEGER,
    "lastSuccessAt" TIMESTAMP(3),
    "lastErrorAt" TIMESTAMP(3),
    "lastErrorClass" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ai_provider_configs_useCase_key" ON "ai_provider_configs"("useCase");

-- CreateIndex
CREATE INDEX "ai_provider_configs_useCase_idx" ON "ai_provider_configs"("useCase");
