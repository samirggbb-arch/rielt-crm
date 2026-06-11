-- TELEGRAM-OUTBOX-RETRY-1 — durable outbox for outbound Telegram sends with bounded retry.
-- Additive: a single CREATE TABLE + indexes (incl. one unique index on idempotencyKey).
-- No change to any existing table, no foreign keys, no relations to existing models. Non-destructive.

-- CreateTable
CREATE TABLE "telegram_outbox_messages" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "telegramUserId" TEXT,
    "userId" TEXT,
    "direction" TEXT NOT NULL DEFAULT 'outbound',
    "messageType" TEXT NOT NULL,
    "textPreview" TEXT,
    "payload" JSONB,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "telegramMessageId" TEXT,
    "relatedInboxEventId" TEXT,
    "relatedDraftId" TEXT,
    "handler" TEXT,
    "routeResult" TEXT,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "telegram_outbox_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "telegram_outbox_messages_idempotencyKey_key" ON "telegram_outbox_messages"("idempotencyKey");

-- CreateIndex
CREATE INDEX "telegram_outbox_messages_status_nextAttemptAt_idx" ON "telegram_outbox_messages"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "telegram_outbox_messages_chatId_createdAt_idx" ON "telegram_outbox_messages"("chatId", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_outbox_messages_userId_createdAt_idx" ON "telegram_outbox_messages"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "telegram_outbox_messages_relatedDraftId_idx" ON "telegram_outbox_messages"("relatedDraftId");
