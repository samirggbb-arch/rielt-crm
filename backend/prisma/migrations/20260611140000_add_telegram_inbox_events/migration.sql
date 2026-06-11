-- TELEGRAM-INBOX-EVENT-LOG-1 — durable append-only log of inbound Telegram activity
-- + routing result, for an admin per-user operational/debug view.
-- Additive: a single CREATE TABLE + 4 indexes. No change to any existing table,
-- no column alterations, no foreign keys, no relations to existing models. Non-destructive.

-- CreateTable
CREATE TABLE "telegram_inbox_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT,
    "telegramMessageId" TEXT,
    "updateId" TEXT,
    "eventType" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'inbound',
    "textPreview" TEXT,
    "handler" TEXT,
    "routeResult" TEXT,
    "draftId" TEXT,
    "crmEntityType" TEXT,
    "crmEntityId" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telegram_inbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "telegram_inbox_events_userId_createdAt_idx" ON "telegram_inbox_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_inbox_events_chatId_createdAt_idx" ON "telegram_inbox_events"("chatId", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_inbox_events_handler_createdAt_idx" ON "telegram_inbox_events"("handler", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_inbox_events_draftId_idx" ON "telegram_inbox_events"("draftId");
