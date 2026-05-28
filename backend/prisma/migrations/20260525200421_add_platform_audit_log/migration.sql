-- CreateTable
CREATE TABLE "platform_audit_log" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "actorUserId" TEXT,
    "targetUserId" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "severity" TEXT NOT NULL DEFAULT 'info',
    "ip" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "platform_audit_log_createdAt_idx" ON "platform_audit_log"("createdAt");

-- CreateIndex
CREATE INDEX "platform_audit_log_category_createdAt_idx" ON "platform_audit_log"("category", "createdAt");

-- CreateIndex
CREATE INDEX "platform_audit_log_actorUserId_createdAt_idx" ON "platform_audit_log"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "platform_audit_log_targetUserId_createdAt_idx" ON "platform_audit_log"("targetUserId", "createdAt");

-- CreateIndex
CREATE INDEX "platform_audit_log_eventType_createdAt_idx" ON "platform_audit_log"("eventType", "createdAt");
