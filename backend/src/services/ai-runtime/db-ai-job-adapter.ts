// AI Runtime — DB-backed queue adapter (Option B) — AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b
//
// Implements AiJobQueueAdapter over the ai_jobs / ai_job_attempts tables using
// Prisma. THIS BLOCK IS ADAPTER-ONLY:
//   - NO worker loop (no setInterval / no while-true polling here)
//   - NO AI provider calls (no fetch, no claude.service, no EU gateway)
//   - NO credit ledger writes (no spendAiCredits / refundAiCredits) — charging
//     is wired in AI-RUNTIME-LEDGER-INTEGRATION-1; markJobSucceeded leaves
//     chargedLedgerId null on purpose.
//
// Concurrency: claimNextAiJob uses a conservative "ordered findFirst + guarded
// updateMany" transaction (the same anti-race idiom as ai-credits.spendAiCredits)
// instead of raw SELECT ... FOR UPDATE SKIP LOCKED. This is correct for
// low/moderate worker concurrency (Comisio's current single-container stage):
// the guarded update lets exactly one worker win; losers get null and retry.
// A SKIP-LOCKED upgrade can replace the claim body in AI-RUNTIME-WORKER-SKELETON-1
// if contention ever warrants it, without changing this adapter's interface.

import type { PrismaClient } from '@prisma/client'
import type { AiJobQueueAdapter } from './queue-adapter'
import type {
  EnqueueAiJobInput,
  EnqueueAiJobResult,
  GetAiTaskStatusInput,
  AiJobStatusDto,
  ListUserAiJobsInput,
  CancelAiJobInput,
  ClaimNextAiJobInput,
  ClaimedAiJob,
  MarkJobSucceededInput,
  MarkJobFailedInput,
  CreateAiJobAttemptInput,
  FinishAiJobAttemptInput,
} from './types'
import {
  AiJobNotFoundError,
  AiJobForbiddenError,
  AiJobInvalidInputError,
  AiJobInvalidTransitionError,
  AiJobAlreadyTerminalError,
} from './errors'
import {
  CLAIM_ORDER_BY,
  CLAIMABLE_STATUSES,
  CANCELLABLE_STATUSES,
  deriveInputHash,
  deriveIdempotencyKey,
  nextRunAfter,
  shouldRetry,
  toJobStatusDto,
} from './policy'

const DEFAULT_LEASE_MS = 60_000

/** Minimal slice of PrismaClient the adapter needs (eases typing + future DI). */
type PrismaLike = Pick<PrismaClient, 'aiJob' | 'aiJobAttempt' | '$transaction'>

export function createDbAiJobAdapter(prisma: PrismaLike): AiJobQueueAdapter {
  // ── enqueue ────────────────────────────────────────────────────────────────
  async function enqueueAiJob(input: EnqueueAiJobInput): Promise<EnqueueAiJobResult> {
    if (!input.userId) throw new AiJobInvalidInputError('userId is required')
    if (!input.taskType) throw new AiJobInvalidInputError('taskType is required')

    const inputHash = input.inputHash ?? deriveInputHash(input.payload ?? null)
    const idempotencyKey = input.idempotencyKey ?? deriveIdempotencyKey(input.userId, input.taskType, inputHash)

    // Idempotency: return the existing job rather than creating a duplicate.
    const existing = await prisma.aiJob.findUnique({ where: { idempotencyKey } })
    if (existing) {
      return { id: existing.id, status: existing.status, deduped: true }
    }

    try {
      const created = await prisma.aiJob.create({
        data: {
          userId: input.userId,
          taskType: input.taskType,
          status: 'QUEUED',
          inputHash,
          idempotencyKey,
          payload: (input.payload ?? null) as never,
          ...(input.maxAttempts != null ? { maxAttempts: input.maxAttempts } : {}),
          ...(input.priority != null ? { priority: input.priority } : {}),
          ...(input.runAfter != null ? { runAfter: input.runAfter } : {}),
        },
      })
      return { id: created.id, status: created.status, deduped: false }
    } catch (err) {
      // Lost an enqueue race on the unique idempotencyKey — return the winner.
      const raced = await prisma.aiJob.findUnique({ where: { idempotencyKey } })
      if (raced) return { id: raced.id, status: raced.status, deduped: true }
      throw err
    }
  }

  // ── read / status ───────────────────────────────────────────────────────────
  async function loadOwned(jobId: string, userId?: string) {
    const job = await prisma.aiJob.findUnique({ where: { id: jobId } })
    if (!job) throw new AiJobNotFoundError(jobId)
    if (userId != null && job.userId !== userId) throw new AiJobForbiddenError(jobId)
    return job
  }

  async function getAiTaskStatus(input: GetAiTaskStatusInput): Promise<AiJobStatusDto> {
    const job = await loadOwned(input.jobId, input.userId)
    return toJobStatusDto(job)
  }

  async function listUserAiJobs(input: ListUserAiJobsInput): Promise<AiJobStatusDto[]> {
    const take = Math.min(Math.max(1, input.limit ?? 20), 100)
    const jobs = await prisma.aiJob.findMany({
      where: {
        userId: input.userId,
        ...(input.status ? { status: input.status } : {}),
        ...(input.taskType ? { taskType: input.taskType } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    })
    return jobs.map(toJobStatusDto)
  }

  // ── cancel (cooperative — no process is killed; no worker exists yet) ───────
  async function cancelAiJob(input: CancelAiJobInput): Promise<AiJobStatusDto> {
    const job = await loadOwned(input.jobId, input.userId)
    if (!CANCELLABLE_STATUSES.includes(job.status)) {
      throw new AiJobAlreadyTerminalError(job.id, job.status)
    }
    if (job.status === 'QUEUED') {
      // Not yet claimed → cancel immediately.
      const updated = await prisma.aiJob.update({
        where: { id: job.id },
        data: { status: 'CANCELLED', cancelRequestedAt: new Date(), finishedAt: new Date() },
      })
      return toJobStatusDto(updated)
    }
    // RUNNING / RETRYING → request cooperative cancellation; the future worker
    // observes cancelRequestedAt at an attempt boundary. Status stays as-is.
    const updated = await prisma.aiJob.update({
      where: { id: job.id },
      data: { cancelRequestedAt: new Date() },
    })
    return toJobStatusDto(updated)
  }

  // ── claim (atomic, guarded) ─────────────────────────────────────────────────
  async function claimNextAiJob(input: ClaimNextAiJobInput): Promise<ClaimedAiJob | null> {
    const now = input.now ?? new Date()
    const leaseMs = input.leaseMs ?? DEFAULT_LEASE_MS

    return prisma.$transaction(async (tx) => {
      // Eligible candidate: claimable status, due, not held by a live lease.
      const candidate = await tx.aiJob.findFirst({
        where: {
          status: { in: [...CLAIMABLE_STATUSES] },
          runAfter: { lte: now },
          OR: [{ leasedUntil: null }, { leasedUntil: { lt: now } }],
          ...(input.taskTypes && input.taskTypes.length ? { taskType: { in: input.taskTypes } } : {}),
        },
        orderBy: CLAIM_ORDER_BY,
      })
      if (!candidate) return null

      // Guarded claim: only succeeds if no other worker changed the row first.
      const claim = await tx.aiJob.updateMany({
        where: {
          id: candidate.id,
          status: candidate.status,
          OR: [{ leasedUntil: null }, { leasedUntil: { lt: now } }],
        },
        data: {
          status: 'RUNNING',
          lockedBy: input.lockedBy,
          leasedUntil: new Date(now.getTime() + leaseMs),
          attemptsCount: { increment: 1 },
          ...(candidate.startedAt == null ? { startedAt: now } : {}),
        },
      })
      if (claim.count === 0) return null // lost the race — caller retries

      const claimed = await tx.aiJob.findUnique({ where: { id: candidate.id } })
      if (!claimed) return null
      return {
        id: claimed.id,
        userId: claimed.userId,
        taskType: claimed.taskType,
        payload: claimed.payload,
        attemptsCount: claimed.attemptsCount,
        maxAttempts: claimed.maxAttempts,
        leasedUntil: claimed.leasedUntil,
      }
    })
  }

  // ── transitions ──────────────────────────────────────────────────────────────
  async function markJobSucceeded(input: MarkJobSucceededInput): Promise<AiJobStatusDto> {
    const now = input.now ?? new Date()
    const job = await prisma.aiJob.findUnique({ where: { id: input.jobId } })
    if (!job) throw new AiJobNotFoundError(input.jobId)
    if (job.status !== 'RUNNING') throw new AiJobInvalidTransitionError(job.status, 'SUCCEEDED')
    const updated = await prisma.aiJob.update({
      where: { id: job.id },
      data: {
        status: 'SUCCEEDED',
        result: (input.result ?? null) as never,
        finishedAt: now,
        leasedUntil: null,
        lockedBy: null,
        // chargedLedgerId intentionally NOT set here — charging is BL-198e.
      },
    })
    return toJobStatusDto(updated)
  }

  async function markJobFailedOrRetrying(input: MarkJobFailedInput): Promise<AiJobStatusDto> {
    const now = input.now ?? new Date()
    const job = await prisma.aiJob.findUnique({ where: { id: input.jobId } })
    if (!job) throw new AiJobNotFoundError(input.jobId)
    if (job.status !== 'RUNNING') throw new AiJobInvalidTransitionError(job.status, 'FAILED')

    if (shouldRetry(input.retryable, job.attemptsCount, job.maxAttempts)) {
      const updated = await prisma.aiJob.update({
        where: { id: job.id },
        data: {
          status: 'RETRYING',
          errorCode: input.errorCode,
          errorMessage: input.errorMessage ?? null,
          runAfter: nextRunAfter(now, job.attemptsCount, undefined, input.backoffMs),
          leasedUntil: null,
          lockedBy: null,
        },
      })
      return toJobStatusDto(updated)
    }

    const updated = await prisma.aiJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        errorCode: input.errorCode,
        errorMessage: input.errorMessage ?? null,
        finishedAt: now,
        leasedUntil: null,
        lockedBy: null,
      },
    })
    return toJobStatusDto(updated)
  }

  async function markJobExpired(jobId: string, now: Date = new Date()): Promise<AiJobStatusDto> {
    // Guarded: only open (non-terminal) jobs can expire.
    await prisma.aiJob.updateMany({
      where: { id: jobId, status: { in: ['QUEUED', 'RUNNING', 'RETRYING'] } },
      data: { status: 'EXPIRED', expiredAt: now, finishedAt: now, leasedUntil: null, lockedBy: null },
    })
    const job = await prisma.aiJob.findUnique({ where: { id: jobId } })
    if (!job) throw new AiJobNotFoundError(jobId)
    return toJobStatusDto(job)
  }

  // ── attempt audit rows ───────────────────────────────────────────────────────
  async function createAiJobAttempt(input: CreateAiJobAttemptInput) {
    const now = input.now ?? new Date()
    const attempt = await prisma.aiJobAttempt.create({
      data: {
        jobId: input.jobId,
        attemptNo: input.attemptNo,
        status: 'RUNNING',
        startedAt: now,
        provider: input.provider ?? null,
      },
    })
    return { id: attempt.id, attemptNo: attempt.attemptNo }
  }

  async function finishAiJobAttempt(input: FinishAiJobAttemptInput): Promise<void> {
    const now = input.now ?? new Date()
    await prisma.aiJobAttempt.update({
      where: { id: input.attemptId },
      data: {
        status: input.status,
        finishedAt: now,
        provider: input.provider ?? undefined,
        providerRequestId: input.providerRequestId ?? undefined,
        promptTokens: input.promptTokens ?? undefined,
        completionTokens: input.completionTokens ?? undefined,
        totalTokens: input.totalTokens ?? undefined,
        estimatedCost: input.estimatedCost ?? undefined,
        actualCost: input.actualCost ?? undefined,
        errorCode: input.errorCode ?? undefined,
        errorMessage: input.errorMessage ?? undefined,
      },
    })
  }

  return {
    enqueueAiJob,
    getAiTaskStatus,
    listUserAiJobs,
    cancelAiJob,
    claimNextAiJob,
    markJobSucceeded,
    markJobFailedOrRetrying,
    markJobExpired,
    createAiJobAttempt,
    finishAiJobAttempt,
  }
}
