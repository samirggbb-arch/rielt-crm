-- AlterTable
ALTER TABLE "ai_usage_ledger" ADD COLUMN     "callStatus" TEXT,
ADD COLUMN     "durationMs" INTEGER;

-- CreateIndex
CREATE INDEX "ai_usage_ledger_callStatus_createdAt_idx" ON "ai_usage_ledger"("callStatus", "createdAt");
