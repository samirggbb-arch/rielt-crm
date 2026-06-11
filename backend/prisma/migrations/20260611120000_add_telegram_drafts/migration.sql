-- TELEGRAM-DRAFT-PERSISTENCE-1 — durable Telegram Draft Action state so confirm/
-- cancel survive bot restarts (was an in-memory Map).
-- Additive: a single CREATE TABLE + 2 indexes. No change to any existing table,
-- no column alterations, no relations added to existing models. Non-destructive.

-- CreateTable
CREATE TABLE "telegram_drafts" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT,
    "userId" TEXT,
    "intent" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "sourceMessageId" TEXT,
    "resultType" TEXT,
    "resultId" TEXT,
    "errorCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "telegram_drafts_chatId_status_idx" ON "telegram_drafts"("chatId", "status");

-- CreateIndex
CREATE INDEX "telegram_drafts_status_expiresAt_idx" ON "telegram_drafts"("status", "expiresAt");
