-- AlterTable
ALTER TABLE "deal_tasks" ADD COLUMN     "description" TEXT,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'medium';

-- AlterTable
ALTER TABLE "deals" ADD COLUMN     "probability" INTEGER NOT NULL DEFAULT 25,
ADD COLUMN     "rentDetails" JSONB;
