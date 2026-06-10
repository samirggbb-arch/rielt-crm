import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ADMIN-VISIBILITY-1 — admin AI Runtime observability/control contracts.
// Pure helpers + DI-fake service (no live DB, no provider) + source-scan for the
// admin authz boundary, safe DTO (no payload/result/secrets), and a read-only
// frontend that never creates a job on render.

import {
  buildAdminAiJobsWhere,
  deriveIsStuck,
  canRetryJob,
  canCancelJob,
  toAdminAiJobDto,
  clampPageSize,
  createAdminAiRuntimeService,
  STUCK_GRACE_MS,
} from '../src/services/adminAiRuntime.service'
import { AiJobNotFoundError, AiJobInvalidInputError } from '../src/services/ai-runtime'

const BACKEND = path.join(__dirname, '..')
const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const readB = (rel: string) => fs.readFileSync(path.join(BACKEND, rel), 'utf8')
const readF = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

function jobRow(p: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'job_123456789', userId: 'user_abcdefgh', taskType: 'weekly_report', status: 'FAILED',
    attemptsCount: 2, maxAttempts: 3, runAfter: new Date('2026-06-10T00:00:00Z'),
    startedAt: new Date('2026-06-10T00:00:01Z'), finishedAt: new Date('2026-06-10T00:00:03Z'),
    leasedUntil: null, cancelRequestedAt: null, errorCode: 'provider_unavailable', errorMessage: 'down',
    chargedLedgerId: null, createdAt: new Date('2026-06-10T00:00:00Z'), updatedAt: new Date('2026-06-10T00:00:03Z'),
    ...p,
  } as never
}

// ── pure helpers ─────────────────────────────────────────────────────────────

test('buildAdminAiJobsWhere maps safe filters', () => {
  const now = new Date('2026-06-10T12:00:00Z')
  assert.deepEqual(buildAdminAiJobsWhere({ status: 'FAILED' }), { status: 'FAILED' })
  assert.deepEqual(buildAdminAiJobsWhere({ taskType: 'weekly_report' }), { taskType: 'weekly_report' })
  assert.deepEqual(buildAdminAiJobsWhere({ failedOnly: true }), { status: 'FAILED' })
  assert.equal((buildAdminAiJobsWhere({ hasCharge: false }) as { chargedLedgerId: unknown }).chargedLedgerId, null)
  const stuck = buildAdminAiJobsWhere({ stuckOnly: true }, now)
  assert.equal(stuck.status, 'RUNNING')
  assert.ok((stuck.leasedUntil as { lt: Date }).lt instanceof Date)
})

test('deriveIsStuck: RUNNING past lease (+grace) is stuck; others not', () => {
  const now = new Date('2026-06-10T12:00:00Z')
  assert.equal(deriveIsStuck({ status: 'RUNNING', leasedUntil: new Date(now.getTime() - STUCK_GRACE_MS - 1000) }, now), true)
  assert.equal(deriveIsStuck({ status: 'RUNNING', leasedUntil: null }, now), true)
  assert.equal(deriveIsStuck({ status: 'RUNNING', leasedUntil: new Date(now.getTime() + 60000) }, now), false)
  assert.equal(deriveIsStuck({ status: 'SUCCEEDED', leasedUntil: null }, now), false)
})

test('canRetryJob: only FAILED/EXPIRED + uncharged; canCancelJob: only open states', () => {
  assert.equal(canRetryJob({ status: 'FAILED', chargedLedgerId: null }), true)
  assert.equal(canRetryJob({ status: 'EXPIRED', chargedLedgerId: null }), true)
  assert.equal(canRetryJob({ status: 'FAILED', chargedLedgerId: 'L1' }), false) // charged never retried
  assert.equal(canRetryJob({ status: 'SUCCEEDED', chargedLedgerId: null }), false)
  assert.equal(canRetryJob({ status: 'RUNNING', chargedLedgerId: null }), false)
  for (const s of ['QUEUED', 'RUNNING', 'RETRYING']) assert.equal(canCancelJob({ status: s }), true)
  for (const s of ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']) assert.equal(canCancelJob({ status: s }), false)
})

test('toAdminAiJobDto exposes safe fields ONLY — no payload/result/secret/internal', () => {
  const dto = toAdminAiJobDto(jobRow({ status: 'SUCCEEDED', chargedLedgerId: 'ledger_xyz12345' }), new Date(), true)
  assert.equal(dto.taskType, 'weekly_report')
  assert.equal(dto.hasCharge, true)
  assert.equal(dto.chargedLedgerIdShort, 'ledger_x') // short id only
  assert.equal(dto.hasInsight, true)
  assert.equal(dto.durationMs, 2000)
  for (const leak of ['payload', 'result', 'inputHash', 'idempotencyKey', 'lockedBy', 'leasedUntil', 'chargedLedgerId', 'sourceHash']) {
    assert.ok(!(leak in dto), `DTO must not expose ${leak}`)
  }
})

test('clampPageSize bounds [1,100]', () => {
  assert.equal(clampPageSize(25), 25)
  assert.equal(clampPageSize(9999), 100)
  assert.equal(clampPageSize(0), 1)
  assert.equal(clampPageSize(undefined), 25)
})

// ── DI service ────────────────────────────────────────────────────────────────

function makeService(opts: { jobs?: Record<string, unknown>[]; one?: Record<string, unknown> | null; updateCount?: number } = {}) {
  const calls = { cancel: [] as Array<{ jobId: string }>, updateMany: [] as Array<Record<string, unknown>> }
  const prisma = {
    aiJob: {
      findMany: async () => (opts.jobs ?? []) as never,
      count: async () => (opts.jobs ?? []).length,
      findUnique: async () => (opts.one === undefined ? jobRow() : opts.one) as never,
      groupBy: async (args: { by: string[] }) => {
        if (args.by[0] === 'status') return [{ status: 'FAILED', _count: { _all: 3 } }] as never
        if (args.by[0] === 'taskType') return [{ taskType: 'weekly_report', _count: { _all: 5 } }] as never
        return [{ errorCode: 'provider_unavailable', _count: { _all: 2 } }] as never
      },
      updateMany: async (args: Record<string, unknown>) => { calls.updateMany.push(args); return { count: opts.updateCount ?? 1 } },
    },
    aiJobAttempt: { findMany: async () => [] as never },
    aiInsight: { findMany: async () => [] as never },
    aiUsageLedger: { findUnique: async () => null },
  }
  const service = createAdminAiRuntimeService({
    prisma: prisma as never,
    cancelAiJob: async (input: { jobId: string }) => { calls.cancel.push(input) },
    isAiRuntimeEnabled: () => false,
    isAiRuntimeWorkerEnabled: () => false,
    getProviderBudgetStatus: async () => ({ guardEnabled: false, available: true, reason: 'disabled', failClosed: true, dailyLimitCents: null, monthlyLimitCents: null, dailySpentCents: null, monthlySpentCents: null }),
  })
  return { service, calls }
}

test('getQueueHealth returns counts + safety gates + provider budget; no enqueue/charge possible', async () => {
  const { service } = makeService()
  const health = await service.getQueueHealth()
  assert.equal(health.countsByStatus.FAILED, 3)
  assert.equal(health.countsByTaskType.weekly_report, 5)
  assert.equal(health.runtimeEnabled, false)
  assert.equal(health.workerEnabled, false)
  assert.ok(Array.isArray(health.latestErrors))
  // KILL-SWITCH-1: safety status includes the provider budget guard block.
  assert.ok(health.providerBudget && typeof (health.providerBudget as { guardEnabled: boolean }).guardEnabled === 'boolean', 'queue-health exposes providerBudget')
})

test('admin retry is rejected (503) when the runtime is disabled', () => {
  const ctrl = readB('src/controllers/admin-ai.controller.ts')
  // retryJob must short-circuit on !isAiRuntimeEnabled() with a 503.
  const retryBlock = ctrl.match(/export async function retryJob[\s\S]*?\n}/)
  assert.ok(retryBlock, 'retryJob exists')
  assert.ok(/isAiRuntimeEnabled\(\)/.test(retryBlock![0]) && /503/.test(retryBlock![0]), 'retry rejects 503 when runtime disabled')
})

test('requeueFailedAiJob: FAILED + uncharged → guarded re-queue to QUEUED', async () => {
  const { service, calls } = makeService({ one: jobRow({ status: 'FAILED', chargedLedgerId: null }) })
  await service.requeueFailedAiJob('job_123456789')
  assert.equal(calls.updateMany.length, 1)
  const data = calls.updateMany[0].data as { status: string; attemptsCount: number }
  assert.equal(data.status, 'QUEUED')
  assert.equal(data.attemptsCount, 0)
  const where = calls.updateMany[0].where as { chargedLedgerId: unknown }
  assert.equal(where.chargedLedgerId, null) // guard: never re-queue a charged job
})

test('requeueFailedAiJob: charged job → rejected, NO updateMany (no double-charge path)', async () => {
  const { service, calls } = makeService({ one: jobRow({ status: 'FAILED', chargedLedgerId: 'L1' }) })
  await assert.rejects(() => service.requeueFailedAiJob('job_123456789'), AiJobInvalidInputError)
  assert.equal(calls.updateMany.length, 0)
})

test('requeueFailedAiJob: SUCCEEDED/RUNNING → rejected (invalid state)', async () => {
  for (const status of ['SUCCEEDED', 'RUNNING', 'QUEUED', 'CANCELLED']) {
    const { service, calls } = makeService({ one: jobRow({ status, chargedLedgerId: null }) })
    await assert.rejects(() => service.requeueFailedAiJob('job_123456789'), AiJobInvalidInputError)
    assert.equal(calls.updateMany.length, 0, `${status} must not re-queue`)
  }
})

test('requeueFailedAiJob: missing job → AiJobNotFoundError', async () => {
  const { service } = makeService({ one: null })
  await assert.rejects(() => service.requeueFailedAiJob('nope'), AiJobNotFoundError)
})

test('cancelAiJobAdmin delegates to the adapter cancel (no userId → admin)', async () => {
  const { service, calls } = makeService({ one: jobRow({ status: 'CANCELLED' }) })
  await service.cancelAiJobAdmin('job_123456789')
  assert.deepEqual(calls.cancel, [{ jobId: 'job_123456789' }])
})

// ── source-scan: authz + no provider/charge ──────────────────────────────────

test('admin AI routes are all behind isAdminMiddleware', () => {
  const routes = readB('src/routes/admin.routes.ts')
  for (const line of routes.split('\n').filter((l) => /'\/ai\/(jobs|queue-health)/.test(l) && /router\.(get|post)/.test(l))) {
    assert.ok(/isAdminMiddleware/.test(line), `admin AI route must require isAdminMiddleware: ${line.trim()}`)
  }
  assert.ok(routes.split('\n').filter((l) => /router\.(get|post)\(\s*'\/ai\//.test(l)).length >= 5, 'all 5 admin AI routes registered')
})

test('admin AI controller + service make NO provider/charge/enqueue call', () => {
  for (const rel of ['src/controllers/admin-ai.controller.ts', 'src/services/adminAiRuntime.service.ts']) {
    const src = readB(rel)
    for (const imp of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
      assert.ok(!new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src), `${rel} must not import ${imp}`)
    }
    for (const fn of ['spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'enqueueAiJob', 'requestClaudeJson']) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not call ${fn}()`)
    }
    assert.ok(!/\bfetch\s*\(/.test(src), `${rel} must not call fetch()`)
  }
})

test('service SAFE_JOB_SELECT excludes payload/result/secret columns', () => {
  const src = readB('src/services/adminAiRuntime.service.ts')
  const sel = src.match(/SAFE_JOB_SELECT\s*=\s*\{([\s\S]*?)\}\s*as const/)
  assert.ok(sel, 'SAFE_JOB_SELECT exists')
  for (const col of ['payload', 'result', 'inputHash', 'idempotencyKey', 'lockedBy']) {
    assert.ok(!new RegExp(`\\b${col}\\b`).test(sel![1]), `SAFE_JOB_SELECT must not select ${col}`)
  }
})

// ── source-scan: frontend read-only + safe ───────────────────────────────────

test('admin AI section loads read-only (no job creation on render) + actions behind confirm', () => {
  const src = readF('src/features/admin/AdminAiRuntimeSection.tsx')
  assert.ok(/adminApi\.aiQueueHealth\(\)/.test(src) && /adminApi\.aiJobs\(/.test(src), 'load fetches health + jobs')
  // Mount load must NOT create jobs.
  for (const banned of ['createWeeklyReportJob', "'/ai/jobs'", '/api/ai/jobs']) {
    assert.ok(!src.includes(banned), `admin section must not enqueue (${banned})`)
  }
  assert.ok(/<ConfirmDialog\b/.test(src), 'retry/cancel use the ConfirmDialog primitive')
  assert.ok(!/\b(?:window\s*\.\s*)?(?:confirm|prompt)\s*\(/.test(src), 'no native confirm/prompt call')
  assert.ok(/adminApi\.retryAiJob/.test(src) && /adminApi\.cancelAiJob/.test(src), 'uses admin retry/cancel endpoints')
  for (const banned of ['anthropic', 'claude', 'AI_GATEWAY', 'api.anthropic.com', 'sk-ant']) {
    assert.ok(!new RegExp(banned, 'i').test(src), `no provider ref (${banned})`)
  }
})

test('AdminPage mounts the AI Runtime section', () => {
  const src = readF('src/features/admin/AdminPage.tsx')
  assert.ok(/<AdminAiRuntimeSection\s*\/>/.test(src), 'AdminPage renders <AdminAiRuntimeSection />')
})

test('admin section renders safety badges (runtime/worker/provider budget) — KILL-SWITCH-1', () => {
  const src = readF('src/features/admin/AdminAiRuntimeSection.tsx')
  assert.ok(/SafetyBadge/.test(src), 'has safety badges')
  assert.ok(/providerBudget\.guardEnabled/.test(src) && /providerBudget\.available/.test(src), 'shows provider budget guard status')
})
