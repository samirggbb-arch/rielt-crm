-- ADMIN-AI-RUNTIME-CONTROLS-1 — soft, application-level AI Runtime switches.
-- Additive: a single CREATE TABLE only. No change to existing tables. The row is
-- created lazily on the first admin write (id pinned to 'singleton'); until then
-- reads use safe defaults (all soft-on, no emergency) so behaviour is unchanged.

-- CreateTable
CREATE TABLE "ai_runtime_control" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "softRuntimeEnabled" BOOLEAN NOT NULL DEFAULT true,
    "softWorkerEnabled" BOOLEAN NOT NULL DEFAULT true,
    "emergencyStop" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_runtime_control_pkey" PRIMARY KEY ("id")
);
