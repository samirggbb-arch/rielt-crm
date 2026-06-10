import prisma from '../utils/prisma'
import {
  aiJobQueue,
  aiRuntimeSafety,
  isAiRuntimeEnabled,
  isAiRuntimeWorkerEnabled,
  AiJobNotFoundError,
  AiJobInvalidInputError,
} from './ai-runtime'

// ─────────────────────────────────────────────────────────────────────────────
// Admin AI Runtime observability/control service (ADMIN-VISIBILITY-1)
//
// Admin-scoped READ views over ai_jobs / ai_job_attempts (+ safe linkage to
// ai_usage_ledger / ai_insights) plus two guarded controls (cancel, retry).
//
// SAFETY: this service NEVER calls a provider, NEVER charges, and NEVER enqueues
// a NEW job. The DTOs expose scalars + derived ops fields only — NEVER the raw
// `payload` / `result` values, idempotencyKey, inputHash, lockedBy, lease, prompts,
// secrets, or provider request ids. Retry is a guarded RE-QUEUE of a terminal,
// UNCHARGED failure that re-enters the normal worker → billing path (so a
// weekly_report retry still charges exactly-once only on the next success).
// ─────────────────────────────────────────────────────────────────────────────

const TERMINAL = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']
const CANCELLABLE = ['QUEUED', 'RUNNING', 'RETRYING']
const RETRYABLE_FROM = ['FAILED', 'EXPIRED']
/** A RUNNING job whose lease elapsed by more than this is treated as "stuck". */
export const STUCK_GRACE_MS = 5_000
const MAX_ERROR_MESSAGE = 280

export interface AdminAiJobsFilters {
  status?: string
  taskType?: string
  userId?: string
  from?: string
  to?: string
  hasCharge?: boolean
  hasInsight?: boolean
  failedOnly?: boolean
  stuckOnly?: boolean
  page?: number
  pageSize?: number
}

interface AiJobRow {
  id: string
  userId: string
  taskType: string
  status: string
  attemptsCount: number
  maxAttempts: number
  runAfter: Date
  startedAt: Date | null
  finishedAt: Date | null
  leasedUntil: Date | null
  cancelRequestedAt: Date | null
  errorCode: string | null
  errorMessage: string | null
  chargedLedgerId: string | null
  createdAt: Date
  updatedAt: Date
}

/** Columns the admin views may read — explicitly EXCLUDES payload/result/inputHash/idempotencyKey/lockedBy. */
const SAFE_JOB_SELECT = {
  id: true, userId: true, taskType: true, status: true,
  attemptsCount: true, maxAttempts: true,
  runAfter: true, startedAt: true, finishedAt: true, leasedUntil: true, cancelRequestedAt: true,
  errorCode: true, errorMessage: true, chargedLedgerId: true,
  createdAt: true, updatedAt: true,
} as const

// ── Pure helpers (no DB — unit-testable) ─────────────────────────────────────

function shortId(id: string | null): string | null {
  return id ? id.slice(0, 8) : null
}
function truncate(msg: string | null): string | null {
  return msg ? msg.slice(0, MAX_ERROR_MESSAGE) : null
}

/** A RUNNING job whose lease expired (+grace) is stuck — the worker likely died mid-run. */
export function deriveIsStuck(job: Pick<AiJobRow, 'status' | 'leasedUntil'>, now: Date = new Date()): boolean {
  if (job.status !== 'RUNNING') return false
  if (!job.leasedUntil) return true
  return job.leasedUntil.getTime() + STUCK_GRACE_MS < now.getTime()
}

export function canRetryJob(job: Pick<AiJobRow, 'status' | 'chargedLedgerId'>): boolean {
  return RETRYABLE_FROM.includes(job.status) && job.chargedLedgerId == null
}
export function canCancelJob(job: Pick<AiJobRow, 'status'>): boolean {
  return CANCELLABLE.includes(job.status)
}

/** Safe admin list DTO — scalars + derived ops fields ONLY. */
export function toAdminAiJobDto(job: AiJobRow, now: Date = new Date(), hasInsight = false) {
  const durationMs = job.startedAt && job.finishedAt ? job.finishedAt.getTime() - job.startedAt.getTime() : null
  return {
    id: job.id,
    taskType: job.taskType,
    status: job.status,
    userId: job.userId,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    availableAt: job.runAfter.toISOString(),
    startedAt: job.startedAt ? job.startedAt.toISOString() : null,
    finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
    attemptsCount: job.attemptsCount,
    maxAttempts: job.maxAttempts,
    lastErrorCode: job.errorCode,
    lastErrorMessage: truncate(job.errorMessage),
    hasCharge: job.chargedLedgerId != null,
    chargedLedgerIdShort: shortId(job.chargedLedgerId),
    hasInsight,
    durationMs,
    cancelRequested: job.cancelRequestedAt != null,
    isStuck: deriveIsStuck(job, now),
    canRetry: canRetryJob(job),
    canCancel: canCancelJob(job),
  }
}

/** Build the prisma WHERE for the admin jobs list from safe filters. */
export function buildAdminAiJobsWhere(filters: AdminAiJobsFilters, now: Date = new Date()): Record<string, unknown> {
  const where: Record<string, unknown> = {}
  if (filters.taskType) where.taskType = filters.taskType
  if (filters.userId) where.userId = filters.userId
  if (filters.status) where.status = filters.status
  if (filters.failedOnly) where.status = 'FAILED'
  if (filters.stuckOnly) {
    where.status = 'RUNNING'
    where.leasedUntil = { lt: new Date(now.getTime() - STUCK_GRACE_MS) }
  }
  if (filters.hasCharge === true) where.chargedLedgerId = { not: null }
  if (filters.hasCharge === false) where.chargedLedgerId = null
  if (filters.from || filters.to) {
    const createdAt: Record<string, Date> = {}
    if (filters.from) createdAt.gte = new Date(filters.from)
    if (filters.to) {
      const end = new Date(filters.to)
      end.setHours(23, 59, 59, 999)
      createdAt.lte = end
    }
    where.createdAt = createdAt
  }
  return where
}

export function clampPageSize(value: unknown, def = 25, max = 100): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return def
  return Math.max(1, Math.min(max, Math.trunc(n)))
}

// ── DI factory (DB-touching) ─────────────────────────────────────────────────

export interface AdminAiPrismaLike {
  aiJob: {
    findMany(args: Record<string, unknown>): Promise<AiJobRow[]>
    count(args: { where: Record<string, unknown> }): Promise<number>
    findUnique(args: { where: { id: string }; select?: unknown }): Promise<AiJobRow | null>
    groupBy(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>
    updateMany(args: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<{ count: number }>
  }
  aiJobAttempt: { findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>> }
  aiInsight: { findMany(args: Record<string, unknown>): Promise<Array<{ id: string; status: string; generatedAt: Date | null; generatedByJobId: string | null }>> }
  aiUsageLedger: { findUnique(args: { where: { id: string } }): Promise<{ id: string; creditsDelta: number; type: string; createdAt: Date } | null> }
}

export interface AdminAiRuntimeDeps {
  prisma: AdminAiPrismaLike
  cancelAiJob: (input: { jobId: string }) => Promise<unknown>
  isAiRuntimeEnabled: () => boolean
  isAiRuntimeWorkerEnabled: () => boolean
  /** Provider budget guard status (KILL-SWITCH-1) — flags/limits/spend only, no secrets. */
  getProviderBudgetStatus: () => Promise<unknown>
  now?: () => Date
}

export function createAdminAiRuntimeService(deps: AdminAiRuntimeDeps) {
  const clock = deps.now ?? (() => new Date())

  async function listAiJobs(filters: AdminAiJobsFilters) {
    const now = clock()
    const where = buildAdminAiJobsWhere(filters, now)
    // hasInsight is a join-derived filter — resolve the matching job ids first.
    if (filters.hasInsight !== undefined) {
      const insightRows = await deps.prisma.aiInsight.findMany({ where: { generatedByJobId: { not: null } }, select: { generatedByJobId: true } })
      const ids = insightRows.map((r) => r.generatedByJobId).filter((x): x is string => !!x)
      where.id = filters.hasInsight ? { in: ids } : { notIn: ids }
    }
    const pageSize = clampPageSize(filters.pageSize)
    const page = Math.max(1, Number(filters.page) || 1)
    const [rows, total] = await Promise.all([
      deps.prisma.aiJob.findMany({ where, select: SAFE_JOB_SELECT, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      deps.prisma.aiJob.count({ where }),
    ])
    const insightJobIds = await jobIdsWithInsight(rows.map((r) => r.id))
    return {
      jobs: rows.map((r) => toAdminAiJobDto(r, now, insightJobIds.has(r.id))),
      page,
      pageSize,
      total,
    }
  }

  async function jobIdsWithInsight(jobIds: string[]): Promise<Set<string>> {
    if (jobIds.length === 0) return new Set()
    const rows = await deps.prisma.aiInsight.findMany({ where: { generatedByJobId: { in: jobIds } }, select: { generatedByJobId: true } })
    return new Set(rows.map((r) => r.generatedByJobId).filter((x): x is string => !!x))
  }

  async function getAiJobDetail(id: string) {
    const now = clock()
    const job = await deps.prisma.aiJob.findUnique({ where: { id }, select: SAFE_JOB_SELECT })
    if (!job) throw new AiJobNotFoundError(id)
    const [attempts, insights, ledger] = await Promise.all([
      deps.prisma.aiJobAttempt.findMany({
        where: { jobId: id },
        select: { attemptNo: true, status: true, startedAt: true, finishedAt: true, provider: true, totalTokens: true, errorCode: true, errorMessage: true, createdAt: true },
        orderBy: { attemptNo: 'asc' },
      }),
      deps.prisma.aiInsight.findMany({ where: { generatedByJobId: id }, select: { id: true, status: true, generatedAt: true, generatedByJobId: true } }),
      job.chargedLedgerId ? deps.prisma.aiUsageLedger.findUnique({ where: { id: job.chargedLedgerId } }) : Promise.resolve(null),
    ])
    const insight = insights[0]
    return {
      ...toAdminAiJobDto(job, now, insights.length > 0),
      // Attempts timeline (provider name + timing + safe error; NO providerRequestId / raw response).
      attempts: attempts.map((a) => ({
        attemptNo: a.attemptNo,
        status: a.status,
        provider: a.provider ?? null,
        startedAt: a.startedAt ? (a.startedAt as Date).toISOString() : null,
        finishedAt: a.finishedAt ? (a.finishedAt as Date).toISOString() : null,
        totalTokens: a.totalTokens ?? null,
        errorCode: a.errorCode ?? null,
        errorMessage: truncate((a.errorMessage as string | null) ?? null),
      })),
      billing: ledger ? { ledgerIdShort: shortId(ledger.id), creditsCharged: Math.abs(ledger.creditsDelta), chargedAt: ledger.createdAt.toISOString() } : null,
      insight: insight ? { insightIdShort: shortId(insight.id), status: insight.status, generatedAt: insight.generatedAt ? insight.generatedAt.toISOString() : null } : null,
    }
  }

  async function getQueueHealth() {
    const now = clock()
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const [byStatus, byTaskType, stuckCount, failed24h, latestErrors] = await Promise.all([
      deps.prisma.aiJob.groupBy({ by: ['status'], _count: { _all: true } }),
      deps.prisma.aiJob.groupBy({ by: ['taskType'], _count: { _all: true } }),
      deps.prisma.aiJob.count({ where: { status: 'RUNNING', leasedUntil: { lt: new Date(now.getTime() - STUCK_GRACE_MS) } } }),
      deps.prisma.aiJob.count({ where: { status: 'FAILED', updatedAt: { gte: dayAgo } } }),
      deps.prisma.aiJob.groupBy({ by: ['errorCode'], where: { status: 'FAILED', errorCode: { not: null } }, _count: { _all: true } }),
    ])
    const countsByStatus: Record<string, number> = {}
    for (const r of byStatus) countsByStatus[String(r.status)] = Number((r._count as { _all: number })._all)
    const countsByTaskType: Record<string, number> = {}
    for (const r of byTaskType) countsByTaskType[String(r.taskType)] = Number((r._count as { _all: number })._all)
    const chargedCount = await deps.prisma.aiJob.count({ where: { chargedLedgerId: { not: null } } })
    const providerBudget = await deps.getProviderBudgetStatus()
    return {
      countsByStatus,
      countsByTaskType,
      stuckCount,
      failedLast24h: failed24h,
      chargedCount,
      latestErrors: latestErrors
        .map((r) => ({ errorCode: String(r.errorCode), count: Number((r._count as { _all: number })._all) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      runtimeEnabled: deps.isAiRuntimeEnabled(),
      workerEnabled: deps.isAiRuntimeWorkerEnabled(),
      providerBudget,
      generatedAt: now.toISOString(),
    }
  }

  /** Cancel via the adapter (admin, no ownership). Returns the cancelled job's admin detail. */
  async function cancelAiJobAdmin(id: string) {
    await deps.cancelAiJob({ jobId: id })
    return getAiJobDetail(id)
  }

  /**
   * Admin RE-QUEUE of a terminal, UNCHARGED failure. Guarded: only FAILED/EXPIRED
   * with chargedLedgerId == null may be re-queued (never a charged or running job),
   * re-entering the normal worker → billing path. NEVER charges here.
   */
  async function requeueFailedAiJob(id: string) {
    const now = clock()
    const job = await deps.prisma.aiJob.findUnique({ where: { id }, select: SAFE_JOB_SELECT })
    if (!job) throw new AiJobNotFoundError(id)
    if (job.chargedLedgerId != null) throw new AiJobInvalidInputError('Нельзя перезапустить уже оплаченную задачу')
    if (!RETRYABLE_FROM.includes(job.status)) throw new AiJobInvalidInputError('Перезапустить можно только FAILED/EXPIRED задачи')
    const updated = await deps.prisma.aiJob.updateMany({
      where: { id, status: { in: RETRYABLE_FROM }, chargedLedgerId: null },
      data: {
        status: 'QUEUED',
        runAfter: now,
        attemptsCount: 0,
        leasedUntil: null,
        lockedBy: null,
        startedAt: null,
        finishedAt: null,
        expiredAt: null,
        cancelRequestedAt: null,
        errorCode: null,
        errorMessage: null,
      },
    })
    if (updated.count === 0) throw new AiJobInvalidInputError('Задача изменила статус — перезапуск отменён')
    return getAiJobDetail(id)
  }

  return { listAiJobs, getAiJobDetail, getQueueHealth, cancelAiJobAdmin, requeueFailedAiJob }
}

/** Default admin AI service bound to the shared singletons. */
export const adminAiRuntimeService = createAdminAiRuntimeService({
  prisma: prisma as unknown as AdminAiPrismaLike,
  cancelAiJob: (input) => aiJobQueue.cancelAiJob(input),
  // Env gates re-read at call time (the functions consult process.env each call).
  isAiRuntimeEnabled: () => isAiRuntimeEnabled(),
  isAiRuntimeWorkerEnabled: () => isAiRuntimeWorkerEnabled(),
  getProviderBudgetStatus: async () => (await aiRuntimeSafety.getAiRuntimeSafetyStatus()).providerBudget,
})
