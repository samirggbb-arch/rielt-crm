-- CreateTable
CREATE TABLE "plan_entitlements" (
    "id" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "monthlyAiCredits" INTEGER NOT NULL,
    "maxUsers" INTEGER,
    "maxClients" INTEGER,
    "maxDeals" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_credit_accounts" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "monthlyCreditsLimit" INTEGER NOT NULL,
    "monthlyCreditsUsed" INTEGER NOT NULL DEFAULT 0,
    "purchasedCreditsBalance" INTEGER NOT NULL DEFAULT 0,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "isAiBlocked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_credit_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_usage_ledger" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT,
    "type" TEXT NOT NULL,
    "actionType" TEXT,
    "creditsDelta" INTEGER NOT NULL,
    "creditsBalanceAfter" INTEGER,
    "provider" TEXT,
    "model" TEXT,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "cachedInputTokens" INTEGER,
    "providerCostUsd" DECIMAL(10,6),
    "providerCostRub" DECIMAL(10,4),
    "metadata" JSONB,
    "relatedEntityType" TEXT,
    "relatedEntityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_usage_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_credit_purchases" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packageCode" TEXT NOT NULL,
    "creditsAmount" INTEGER NOT NULL,
    "priceRub" INTEGER NOT NULL,
    "paymentStatus" TEXT NOT NULL,
    "paymentProvider" TEXT,
    "externalPaymentId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_credit_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plan_entitlements_plan_key" ON "plan_entitlements"("plan");

-- CreateIndex
CREATE UNIQUE INDEX "ai_credit_accounts_userId_key" ON "ai_credit_accounts"("userId");

-- CreateIndex
CREATE INDEX "ai_credit_accounts_userId_idx" ON "ai_credit_accounts"("userId");

-- CreateIndex
CREATE INDEX "ai_usage_ledger_userId_createdAt_idx" ON "ai_usage_ledger"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_ledger_actionType_createdAt_idx" ON "ai_usage_ledger"("actionType", "createdAt");

-- CreateIndex
CREATE INDEX "ai_usage_ledger_type_createdAt_idx" ON "ai_usage_ledger"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_credit_purchases_externalPaymentId_key" ON "ai_credit_purchases"("externalPaymentId");

-- CreateIndex
CREATE INDEX "ai_credit_purchases_userId_createdAt_idx" ON "ai_credit_purchases"("userId", "createdAt");
