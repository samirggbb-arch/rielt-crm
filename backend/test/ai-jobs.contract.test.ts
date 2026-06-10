import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-RUNTIME-JOB-API-1 / BL-198d — AI job API controller/route contract tests.
//
// Two layers, matching repo convention (no live-DB API infra exists, same as
// BL-198b/c):
//   1) A REAL behavioural unit test of the runtime gate (requireAiRuntimeEnabled)
//      via fake req/res/next + toggled env — proves disabled ⇒ 503 and the
//      handler (hence the adapter) is never reached.
//   2) Source-scan contracts over the controller + route source proving the
//      thin adapter wiring, ownership scoping, safe-DTO non-leak, error
//      mapping, and the no-provider/no-ledger/no-worker-boot guarantees.

import { requireAiRuntimeEnabled } from '../src/controllers/ai-jobs.controller'
import { WORKER_SKELETON_ECHO } from '../src/services/ai-runtime'
import { ALLOWED_AI_JOB_TASK_TYPES } from '../src/validators/ai-jobs.validator'

const CONTROLLER = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'controllers', 'ai-jobs.controller.ts'),
  'utf8',
)
const ROUTE = fs.readFileSync(path.join(__dirname, '..', 'src', 'routes', 'ai.routes.ts'), 'utf8')

// ── helpers ──────────────────────────────────────────────────────────────────

function fakeRes() {
  const captured: { status?: number; body?: Record<string, unknown> } = {}
  const res = {
    status(code: number) {
      captured.status = code
      return res
    },
    json(body: Record<string, unknown>) {
      captured.body = body
      return res
    },
  }
  return { res, captured }
}

function withEnv(value: string | undefined, fn: () => void) {
  const prev = process.env.AI_RUNTIME_ENABLED
  if (value === undefined) delete process.env.AI_RUNTIME_ENABLED
  else process.env.AI_RUNTIME_ENABLED = value
  try {
    fn()
  } finally {
    if (prev === undefined) delete process.env.AI_RUNTIME_ENABLED
    else process.env.AI_RUNTIME_ENABLED = prev
  }
}

// ── 1) runtime gate (real behaviour) ───────────────────────────────────────────

test('gate: disabled runtime ⇒ 503 AI_RUNTIME_DISABLED and next() is NOT called', () => {
  withEnv(undefined, () => {
    const { res, captured } = fakeRes()
    let nextCalled = false
    requireAiRuntimeEnabled({ userId: 'u1' } as never, res as never, () => {
      nextCalled = true
    })
    assert.equal(captured.status, 503)
    assert.equal(captured.body?.code, 'AI_RUNTIME_DISABLED')
    // next() never fires ⇒ the route handler (and therefore the adapter) is
    // unreachable while the runtime is off. No silent enqueue.
    assert.equal(nextCalled, false)
  })
})

test('gate: explicitly false ⇒ still 503 (no silent enqueue)', () => {
  withEnv('false', () => {
    const { res, captured } = fakeRes()
    let nextCalled = false
    requireAiRuntimeEnabled({ userId: 'u1' } as never, res as never, () => {
      nextCalled = true
    })
    assert.equal(captured.status, 503)
    assert.equal(nextCalled, false)
  })
})

test('gate: enabled runtime ⇒ next() called, no response written', () => {
  withEnv('true', () => {
    const { res, captured } = fakeRes()
    let nextCalled = false
    requireAiRuntimeEnabled({ userId: 'u1' } as never, res as never, () => {
      nextCalled = true
    })
    assert.equal(nextCalled, true)
    assert.equal(captured.status, undefined)
  })
})

// ── 2) allow-list linkage ──────────────────────────────────────────────────────

test('allow-list taskType matches the worker skeleton echo task (no drift)', () => {
  assert.equal(ALLOWED_AI_JOB_TASK_TYPES[0], WORKER_SKELETON_ECHO)
})

// ── 3) controller wiring (source-scan) ─────────────────────────────────────────

test('controller wires each route to the matching adapter method', () => {
  assert.ok(/aiJobQueue\.enqueueAiJob\(/.test(CONTROLLER), 'createJob → enqueueAiJob')
  assert.ok(/aiJobQueue\.getAiTaskStatus\(/.test(CONTROLLER), 'getJob → getAiTaskStatus')
  assert.ok(/aiJobQueue\.listUserAiJobs\(/.test(CONTROLLER), 'listJobs → listUserAiJobs')
  assert.ok(/aiJobQueue\.cancelAiJob\(/.test(CONTROLLER), 'cancelJob → cancelAiJob')
})

test('controller scopes every read/cancel to req.userId (ownership) + reads :id from params', () => {
  // get/cancel resolve the job id from the route param (never from the body).
  assert.ok(/req\.params\['id'\]/.test(CONTROLLER), 'reads :id from route params for get/cancel')
  // every adapter call carries the authenticated user id (server-derived).
  for (const call of ['enqueueAiJob', 'getAiTaskStatus', 'listUserAiJobs', 'cancelAiJob']) {
    assert.ok(
      new RegExp(`${call}\\(\\{[^}]*userId: req\\.userId`).test(CONTROLLER),
      `${call} must be scoped to req.userId`,
    )
  }
})

test('controller maps adapter typed errors to the agreed HTTP codes', () => {
  // not-found / cross-user ⇒ 404 (indistinguishable)
  assert.ok(/AiJobNotFoundError|isHiddenAccessError/.test(CONTROLLER))
  assert.ok(/AiJobForbiddenError/.test(CONTROLLER))
  assert.ok(/404/.test(CONTROLLER))
  // already-terminal / invalid transition ⇒ 409
  assert.ok(/AiJobAlreadyTerminalError/.test(CONTROLLER) && /409/.test(CONTROLLER))
  // validation ⇒ standard envelope
  assert.ok(/respondValidationError\(/.test(CONTROLLER))
})

test('createJob returns 201 for new, 200 for deduped', () => {
  assert.ok(/result\.deduped\s*\?\s*200\s*:\s*201/.test(CONTROLLER), 'status keyed off deduped flag')
})

test('createJob runs the billing pre-flight BEFORE enqueue and maps 402/403 (no charge in pre-flight)', () => {
  // Pre-flight must precede enqueue in the source order (gate billable tasks early).
  const preflightIdx = CONTROLLER.indexOf('checkAiJobBillingPreflight')
  const enqueueIdx = CONTROLLER.indexOf('enqueueAiJob(')
  assert.ok(preflightIdx > -1 && enqueueIdx > -1 && preflightIdx < enqueueIdx, 'pre-flight precedes enqueue')
  assert.ok(/AiJobInsufficientCreditsError/.test(CONTROLLER) && /\b402\b/.test(CONTROLLER), 'insufficient → 402')
  assert.ok(/AiJobBillingBlockedError/.test(CONTROLLER) && /\b403\b/.test(CONTROLLER), 'blocked → 403')
  // The controller pre-flights but NEVER charges.
  for (const fn of ['spendAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(CONTROLLER), `controller must not call ${fn}()`)
  }
})

test('controller exposes ONLY the safe DTO — no internal/secret fields referenced', () => {
  // The adapter DTO (toJobStatusDto, BL-198b) already strips idempotencyKey /
  // inputHash / lock+lease / chargedLedgerId from every response. Here we assert
  // the controller never re-introduces the internal-only fields — i.e. fields
  // that are NOT a legitimate request input. (idempotencyKey IS a valid POST
  // input, so it appears as `body.idempotencyKey`; its strip-on-output is
  // covered by the BL-198b toJobStatusDto projection test.)
  for (const leak of ['lockedBy', 'leasedUntil', 'inputHash', 'chargedLedgerId']) {
    assert.ok(!new RegExp(`\\b${leak}\\b`).test(CONTROLLER), `controller must not surface ${leak}`)
  }
})

test('controller never charges / calls a provider / boots the worker', () => {
  for (const banned of ['spendAiCredits', 'refundAiCredits', 'startAiRuntimeWorker', 'maybeStartAiRuntimeWorker', 'createAiRuntimeWorker']) {
    assert.ok(!new RegExp(`\\b${banned}\\s*\\(`).test(CONTROLLER), `controller must not call ${banned}()`)
  }
  assert.ok(!/\bfetch\s*\(/.test(CONTROLLER), 'controller must not call fetch()')
})

// ── 4) route wiring (source-scan) ──────────────────────────────────────────────

test('route applies authMiddleware to the whole AI router (auth required)', () => {
  assert.ok(/router\.use\(authMiddleware\)/.test(ROUTE), 'AI router must require auth')
})

test('route registers all four /jobs endpoints, each behind the runtime gate', () => {
  assert.ok(/router\.post\(\s*'\/jobs',[^)]*requireAiRuntimeEnabled/.test(ROUTE), 'POST /jobs gated')
  assert.ok(/router\.get\(\s*'\/jobs',[^)]*requireAiRuntimeEnabled/.test(ROUTE), 'GET /jobs gated')
  assert.ok(/router\.get\(\s*'\/jobs\/:id',[^)]*requireAiRuntimeEnabled/.test(ROUTE), 'GET /jobs/:id gated')
  assert.ok(/router\.delete\(\s*'\/jobs\/:id',[^)]*requireAiRuntimeEnabled/.test(ROUTE), 'DELETE /jobs/:id gated')
})

test('route applies a conservative create-job limiter to POST /jobs only', () => {
  assert.ok(/createJobLimiter\s*=\s*rateLimit\(/.test(ROUTE), 'create-job limiter defined')
  assert.ok(/router\.post\(\s*'\/jobs',[^)]*createJobLimiter/.test(ROUTE), 'limiter applied to POST /jobs')
  // The existing sync /balance endpoint stays ungated by the runtime gate.
  assert.ok(/router\.get\('\/balance'/.test(ROUTE) && !/'\/balance'[^\n]*requireAiRuntimeEnabled/.test(ROUTE))
})
