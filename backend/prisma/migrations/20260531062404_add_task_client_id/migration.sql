-- AlterTable
ALTER TABLE "deal_tasks" ADD COLUMN     "clientId" TEXT;

-- CreateIndex
CREATE INDEX "deal_tasks_clientId_idx" ON "deal_tasks"("clientId");

-- AddForeignKey
ALTER TABLE "deal_tasks" ADD CONSTRAINT "deal_tasks_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
