/*
  Warnings:

  - You are about to drop the column `completed` on the `deal_tasks` table. All the data in the column will be lost.

*/
-- AlterTable: add status column first, then migrate data, then drop completed
ALTER TABLE "deal_tasks" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'open';
UPDATE "deal_tasks" SET "status" = 'done' WHERE "completed" = true;
ALTER TABLE "deal_tasks" DROP COLUMN "completed";

-- AlterTable
ALTER TABLE "deals" ADD COLUMN     "closedAt" TIMESTAMP(3);
