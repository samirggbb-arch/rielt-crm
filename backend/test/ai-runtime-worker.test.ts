import assert from 'node:assert/strict'
import { test, beforeEach, afterEach } from 'node:test'

// AI-RUNTIME-WORKER-SKELETON-1 / BL-198c — worker skeleton lifecycle tests.
// No live DB and no provider: a fake in-memory adapter (DI) drives the real
// worker logic. Env helpers are exercised by mutating process.env (restored).

import {
  isAiRuntimeEnabled,
  isAiRuntimeWorkerEnabled,
  getWorkerPollMs,
  getWorkerLeaseMs,
  getWorkerId,
  getMaxConcurrency,
} from '../src/services/ai-runtime/worker-config'
import {
  executeClaimedAiJobSkeleton,
  runOneAiRuntimeTick,
  createAiRuntimeWorker,
  maybeStartAiRuntimeWorker,
  WORKER_SKELETON_ECHO,
  AI_TASK_UNSUPPORTED,
  type TickResult,
} from '../src/services/ai-runtime/worker-skeleton'

// ── Fake adapter (records calls; returns canned jobs) ─────────────────────────

interface Call { fn: string; args: unknown }
function makeFakeAdapter(claimQueue: Array<{ id: string; userId: string; taskType: string; payload: unknown; attemptsCount: number; maxAttempts: number; leasedUntil: Date | null } | null>) {
  const calls: Call[] = []
  let attemptSeq = 0
  return {
    calls,
    async claimNextAiJob(args: unknown) {
      calls.push({ fn: 'claimNextAiJob', args })
      return claimQueue.length ? claimQueue.shift()! : null
    },
    async createAiJobAttempt(args: { jobId: string; attemptNo: number }) {
      calls.push({ fn: 'createAiJobAttempt', args })
      attemptSeq += 1
      return { id: `attempt-${attemptSeq}`, attemptNo: args.attemptNo }
    },
    async finishAiJobAttempt(args: unknown) {
      calls.push({ fn: 'finishAiJobAttempt', args })
    },
    async markJobSucceeded(args: unknown) {
      calls.push({ fn: 'markJobSucceeded', args })
      return {} as never
    },
    async markJobFailedOrRetrying(args: unknown) {
      calls.push({ fn: 'markJobFailedOrRetrying', args })
      return {} as never
    },
  }
}

function job(taskType: string, extra: Partial<{ payload: unknown; attemptsCount: number }> = {}) {
  return {
    id: 'job1',
    userId: 'u1',
    taskType,
    payload: extra.payload ?? null,
    attemptsCount: extra.attemptsCount ?? 1,
    maxAttempts: 3,
    leasedUntil: null as Date | null,
  }
}

const TICK_OPTS = { lockedBy: 'test-worker', leaseMs: 60_000 }

// ── Env gating ────────────────────────────────────────────────────────────────

const ENV_KEYS = ['AI_RUNTIME_ENABLED', 'AI_RUNTIME_WORKER_ENABLED', 'AI_RUNTIME_WORKER_POLL_MS', 'AI_RUNTIME_MAX_CONCURRENCY', 'AI_RUNTIME_WORKER_ID', 'AI_RUNTIME_WORKER_LEASE_MS']
let savedEnv: Record<string, string | undefined> = {}
beforeEach(() => { savedEnv = {}; for (const k of ENV_KEYS) { savedEnv[k] = process.env[k]; delete process.env[k] } })
afterEach(() => { for (const k of ENV_KEYS) { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k] } })

test('§env default: AI Runtime + worker are DISABLED when env unset', () => {
  assert.equal(isAiRuntimeEnabled(), false)
  assert.equal(isAiRuntimeWorkerEnabled(), false)
})

test('§env worker requires BOTH master + worker switch true', () => {
  process.env.AI_RUNTIME_ENABLED = 'true'
  assert.equal(isAiRuntimeWorkerEnabled(), false, 'master alone is not enough')
  process.env.AI_RUNTIME_WORKER_ENABLED = 'true'
  assert.equal(isAiRuntimeWorkerEnabled(), true)
  process.env.AI_RUNTIME_ENABLED = 'false'
  assert.equal(isAiRuntimeWorkerEnabled(), false, 'worker alone is not enough')
})

test('§env truthy parsing accepts true/1/yes/on only', () => {
  for (const v of ['true', '1', 'yes', 'on', 'TRUE', ' On ']) {
    process.env.AI_RUNTIME_ENABLED = v
    assert.equal(isAiRuntimeEnabled(), true, `"${v}" should enable`)
  }
  for (const v of ['false', '0', 'no', 'off', '', 'maybe']) {
    process.env.AI_RUNTIME_ENABLED = v
    assert.equal(isAiRuntimeEnabled(), false, `"${v}" should NOT enable`)
  }
})

test('§env poll/lease/concurrency defaults + clamps', () => {
  assert.equal(getWorkerPollMs(), 2_000)
  assert.equal(getWorkerLeaseMs(), 60_000)
  assert.equal(getMaxConcurrency(), 1)
  process.env.AI_RUNTIME_WORKER_POLL_MS = '50'      // below min
  assert.equal(getWorkerPollMs(), 250)
  process.env.AI_RUNTIME_WORKER_POLL_MS = '999999'  // above max
  assert.equal(getWorkerPollMs(), 60_000)
  process.env.AI_RUNTIME_MAX_CONCURRENCY = '100'
  assert.equal(getMaxConcurrency(), 8)
  process.env.AI_RUNTIME_WORKER_ID = 'runner-a'
  assert.equal(getWorkerId(), 'runner-a')
})

// ── Pure skeleton execution ───────────────────────────────────────────────────

test('executeClaimedAiJobSkeleton echoes ONLY sanitized metadata for echo task', () => {
  const r = executeClaimedAiJobSkeleton({ taskType: WORKER_SKELETON_ECHO, payload: { name: 'Иван', phone: '+700' }, attemptsCount: 2 })
  assert.ok(r.ok)
  if (r.ok) {
    assert.deepEqual(r.result, { skeleton: true, echoedTaskType: WORKER_SKELETON_ECHO, attemptNo: 2, payloadKeys: ['name', 'phone'] })
    // no payload VALUES leaked
    assert.ok(!JSON.stringify(r.result).includes('Иван'))
    assert.ok(!JSON.stringify(r.result).includes('+700'))
  }
})

test('executeClaimedAiJobSkeleton rejects unsupported taskType (terminal, no retry)', () => {
  const r = executeClaimedAiJobSkeleton({ taskType: 'weekly_report', payload: null, attemptsCount: 1 })
  assert.deepEqual(r, { ok: false, errorCode: AI_TASK_UNSUPPORTED, retryable: false })
})

// ── runOneAiRuntimeTick lifecycle (fake adapter) ──────────────────────────────

test('tick with no job -> idle, no attempt created', async () => {
  const fake = makeFakeAdapter([null])
  const res: TickResult = await runOneAiRuntimeTick(fake, TICK_OPTS)
  assert.equal(res.status, 'idle')
  assert.equal(fake.calls.filter((c) => c.fn === 'claimNextAiJob').length, 1, 'claim called once')
  assert.equal(fake.calls.filter((c) => c.fn === 'createAiJobAttempt').length, 0)
})

test('tick on echo job -> attempt created, finished SUCCEEDED, job marked succeeded', async () => {
  const fake = makeFakeAdapter([job(WORKER_SKELETON_ECHO, { payload: { a: 1 }, attemptsCount: 1 })])
  const res = await runOneAiRuntimeTick(fake, TICK_OPTS)
  assert.equal(res.status, 'succeeded')
  assert.equal(res.jobId, 'job1')
  const names = fake.calls.map((c) => c.fn)
  assert.deepEqual(names, ['claimNextAiJob', 'createAiJobAttempt', 'finishAiJobAttempt', 'markJobSucceeded'])
  const finish = fake.calls.find((c) => c.fn === 'finishAiJobAttempt')!.args as { status: string }
  assert.equal(finish.status, 'SUCCEEDED')
  const succ = fake.calls.find((c) => c.fn === 'markJobSucceeded')!.args as { result: { skeleton: boolean } }
  assert.equal(succ.result.skeleton, true, 'sanitized echo result saved')
})

test('tick on unsupported task -> FAILED attempt + markFailedOrRetrying retryable=false (no retry)', async () => {
  const fake = makeFakeAdapter([job('weekly_report')])
  const res = await runOneAiRuntimeTick(fake, TICK_OPTS)
  assert.equal(res.status, 'failed')
  const finish = fake.calls.find((c) => c.fn === 'finishAiJobAttempt')!.args as { status: string; errorCode: string }
  assert.equal(finish.status, 'FAILED')
  const failed = fake.calls.find((c) => c.fn === 'markJobFailedOrRetrying')!.args as { retryable: boolean; errorCode: string }
  assert.equal(failed.retryable, false)
  assert.equal(failed.errorCode, AI_TASK_UNSUPPORTED)
  assert.ok(!fake.calls.some((c) => c.fn === 'markJobSucceeded'), 'never succeeds an unsupported task')
})

test('tick never charges credits (no spend/refund anywhere in the call log)', async () => {
  const fake = makeFakeAdapter([job(WORKER_SKELETON_ECHO)])
  await runOneAiRuntimeTick(fake, TICK_OPTS)
  for (const c of fake.calls) {
    assert.ok(!/spend|refund|charge/i.test(c.fn), `tick must not call a charging fn (${c.fn})`)
  }
})

// ── Poller lifecycle (gated, stoppable) ───────────────────────────────────────

test('disabled worker start() is inert — never claims, isRunning() false', () => {
  const fake = makeFakeAdapter([job(WORKER_SKELETON_ECHO)])
  const w = createAiRuntimeWorker({ adapter: fake, enabled: false, pollMs: 100, log: () => {} })
  w.start()
  assert.equal(w.isRunning(), false)
  assert.equal(fake.calls.length, 0, 'disabled worker must not poll/claim')
  w.stop()
})

test('enabled worker start()/stop() toggles the interval; stop is idempotent', () => {
  const fake = makeFakeAdapter([])
  const w = createAiRuntimeWorker({ adapter: fake, enabled: true, pollMs: 100_000, log: () => {} })
  assert.equal(w.isRunning(), false)
  w.start()
  assert.equal(w.isRunning(), true)
  w.start() // already running — no double interval
  assert.equal(w.isRunning(), true)
  w.stop()
  assert.equal(w.isRunning(), false)
  w.stop() // idempotent
  assert.equal(w.isRunning(), false)
})

test('enabled worker tick() runs the lifecycle directly', async () => {
  const fake = makeFakeAdapter([job(WORKER_SKELETON_ECHO)])
  const w = createAiRuntimeWorker({ adapter: fake, enabled: true, pollMs: 100_000, log: () => {} })
  const res = await w.tick()
  assert.equal(res.status, 'succeeded')
  w.stop()
})

test('maybeStartAiRuntimeWorker returns null and starts nothing when disabled (default)', () => {
  // env is cleared by beforeEach -> disabled
  const w = maybeStartAiRuntimeWorker()
  assert.equal(w, null)
})
