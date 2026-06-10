-- CreateEnum
CREATE TYPE "AiInsightStatus" AS ENUM ('GENERATING', 'READY', 'STALE', 'FAILED', 'INVALIDATED');

-- CreateEnum
CREATE TYPE "AiInsightSource" AS ENUM ('AI_GENERATED', 'SYSTEM', 'PLACEHOLDER');

-- CreateTable
CREATE TABLE "ai_insights" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL DEFAULT '',
    "insightType" TEXT NOT NULL,
    "source" "AiInsightSource" NOT NULL DEFAULT 'AI_GENERATED',
    "status" "AiInsightStatus" NOT NULL DEFAULT 'GENERATING',
    "sourceHash" TEXT NOT NULL DEFAULT '',
    "content" JSONB,
    "summaryText" TEXT,
    "generatedByJobId" TEXT,
    "generatedAt" TIMESTAMP(3),
    "staleAt" TIMESTAMP(3),
    "invalidatedAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_insights_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_insights_generatedByJobId_idx" ON "ai_insights"("generatedByJobId");

-- CreateIndex
CREATE INDEX "ai_insights_status_updatedAt_idx" ON "ai_insights"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ai_insights_userId_scopeType_scopeId_insightType_key" ON "ai_insights"("userId", "scopeType", "scopeId", "insightType");

-- AddForeignKey
ALTER TABLE "ai_insights" ADD CONSTRAINT "ai_insights_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
