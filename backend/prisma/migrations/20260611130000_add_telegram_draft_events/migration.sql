-- TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — append-only audit trail for the Telegram
-- draft lifecycle.
-- Additive: a single CREATE TABLE + 2 indexes. No change to any existing table,
-- no column alterations, no foreign keys, no relations to existing models. Non-destructive.

-- CreateTable
CREATE TABLE "telegram_draft_events" (
    "id" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT,
    "eventType" TEXT NOT NULL,
    "intent" TEXT,
    "statusBefore" TEXT,
    "statusAfter" TEXT,
    "crmEntityType" TEXT,
    "crmEntityId" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_draft_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "telegram_draft_events_draftId_createdAt_idx" ON "telegram_draft_events"("draftId", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_draft_events_chatId_createdAt_idx" ON "telegram_draft_events"("chatId", "createdAt");
