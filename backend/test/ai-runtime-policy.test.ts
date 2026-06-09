import assert from 'node:assert/strict'
import { test } from 'node:test'

// AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b — pure-helper unit tests for the AI
// Runtime policy module (no DB, no I/O). These lock the job state machine,
// idempotency/backoff math, retryable classification, claim ordering and the
// safe DTO projection that the DB adapter composes.

import {
  JOB_TRANSITIONS,
  canTransition,
  isTerminal,
  OPEN_STATUSES,
  TERMINAL_STATUSES,
  CLAIMABLE_STATUSES,
  CANCELLABLE_STATUSES,
  CLAIM_ORDER_BY,
  DEFAULT_RETRY_POLICY,
  RETRYABLE_ERROR_CODES,
  isRetryableErrorCode,
  computeBackoffMs,
  nextRunAfter,
  shouldRetry,
  deriveInputHash,
  deriveIdempotencyKey,
  canonicalJson,
  toJobStatusDto,
} from '../src/services/ai-runtime/policy'

// ── State machine ─────────────────────────────────────────────────────────────

test('terminal vs open status sets are disjoint and complete', () => {
  assert.deepEqual([...OPEN_STATUSES], ['QUEUED', 'RUNNING', 'RETRYING'])
  assert.deepEqual([...TERMINAL_STATUSES], ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED'])
  for (const s of TERMINAL_STATUSES) assert.ok(isTerminal(s))
  for (const s of OPEN_STATUSES) assert.ok(!isTerminal(s))
})

test('claimable = QUEUED/RETRYING; cancellable = QUEUED/RUNNING/RETRYING', () => {
  assert.deepEqual([...CLAIMABLE_STATUSES], ['QUEUED', 'RETRYING'])
  assert.deepEqual([...CANCELLABLE_STATUSES], ['QUEUED', 'RUNNING', 'RETRYING'])
})

test('transition matrix allows the happy + retry + cancel/expire paths only', () => {
  assert.ok(canTransition('QUEUED', 'RUNNING'))
  assert.ok(canTransition('RUNNING', 'SUCCEEDED'))
  assert.ok(canTransition('RUNNING', 'RETRYING'))
  assert.ok(canTransition('RETRYING', 'RUNNING'))
  assert.ok(canTransition('RUNNING', 'FAILED'))
  assert.ok(canTransition('QUEUED', 'CANCELLED'))
  assert.ok(canTransition('RUNNING', 'EXPIRED'))
  // forbidden
  assert.ok(!canTransition('QUEUED', 'SUCCEEDED'), 'cannot succeed before running')
  assert.ok(!canTransition('SUCCEEDED', 'RUNNING'), 'terminal is final')
  assert.ok(!canTransition('FAILED', 'RETRYING'), 'failed is terminal, not re-runnable')
  for (const t of TERMINAL_STATUSES) {
    assert.deepEqual([...JOB_TRANSITIONS[t]], [], `${t} must have no outgoing transitions`)
  }
})

// ── Claim ordering ────────────────────────────────────────────────────────────

test('claim order = priority desc, runAfter asc, createdAt asc', () => {
  assert.deepEqual(CLAIM_ORDER_BY, [
    { priority: 'desc' },
    { runAfter: 'asc' },
    { createdAt: 'asc' },
  ])
})

// ── Idempotency + hashing ─────────────────────────────────────────────────────

test('deriveInputHash is stable and order-independent for objects', () => {
  const a = deriveInputHash({ x: 1, y: { b: 2, a: 1 } })
  const b = deriveInputHash({ y: { a: 1, b: 2 }, x: 1 })
  assert.equal(a, b, 'key order must not change the hash')
  assert.match(a, /^[0-9a-f]{64}$/, 'sha256 hex')
})

test('deriveInputHash differs for different payloads', () => {
  assert.notEqual(deriveInputHash({ x: 1 }), deriveInputHash({ x: 2 }))
  assert.notEqual(deriveInputHash(null), deriveInputHash({}))
})

test('deriveIdempotencyKey binds user + taskType + inputHash', () => {
  const h = deriveInputHash({ q: 1 })
  const k1 = deriveIdempotencyKey('u1', 'weekly_report', h)
  const k2 = deriveIdempotencyKey('u2', 'weekly_report', h)
  const k3 = deriveIdempotencyKey('u1', 'lead_parsing', h)
  assert.match(k1, /^[0-9a-f]{64}$/)
  assert.notEqual(k1, k2, 'different users -> different key')
  assert.notEqual(k1, k3, 'different taskType -> different key')
  assert.equal(k1, deriveIdempotencyKey('u1', 'weekly_report', h), 'deterministic')
})

test('canonicalJson sorts keys recursively', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":1}')
  assert.equal(canonicalJson([3, { z: 1, a: 2 }]), '[3,{"a":2,"z":1}]')
})

// ── Backoff / retry ───────────────────────────────────────────────────────────

test('exponential backoff grows and is capped', () => {
  assert.equal(computeBackoffMs(1), 2_000)
  assert.equal(computeBackoffMs(2), 4_000)
  assert.equal(computeBackoffMs(3), 8_000)
  assert.equal(computeBackoffMs(4), 16_000)
  assert.equal(computeBackoffMs(5), 30_000, 'capped at capMs')
  assert.equal(computeBackoffMs(100), 30_000, 'stays capped, no overflow')
})

test('linear backoff strategy', () => {
  const p = { baseMs: 1_000, capMs: 10_000, strategy: 'linear' as const }
  assert.equal(computeBackoffMs(1, p), 1_000)
  assert.equal(computeBackoffMs(3, p), 3_000)
  assert.equal(computeBackoffMs(50, p), 10_000)
})

test('computeBackoffMs floors attempts at 1 and never goes below base', () => {
  assert.equal(computeBackoffMs(0), 2_000)
  assert.equal(computeBackoffMs(-5), 2_000)
})

test('nextRunAfter adds backoff to now; override respected', () => {
  const now = new Date('2026-06-09T00:00:00.000Z')
  assert.equal(nextRunAfter(now, 1).getTime(), now.getTime() + 2_000)
  assert.equal(nextRunAfter(now, 1, undefined, 500).getTime(), now.getTime() + 500)
  assert.equal(nextRunAfter(now, 1, undefined, -100).getTime(), now.getTime(), 'negative override clamped to 0')
})

test('retryable classification', () => {
  assert.deepEqual([...RETRYABLE_ERROR_CODES], ['provider_timeout', 'provider_5xx', 'network_error', 'gateway_unavailable'])
  assert.ok(isRetryableErrorCode('provider_timeout'))
  assert.ok(!isRetryableErrorCode('insufficient_credits'))
  assert.ok(!isRetryableErrorCode('schema_invalid'))
})

test('shouldRetry needs retryable AND attempts below max', () => {
  assert.ok(shouldRetry(true, 1, 3))
  assert.ok(shouldRetry(true, 2, 3))
  assert.ok(!shouldRetry(true, 3, 3), 'at max -> terminal')
  assert.ok(!shouldRetry(false, 1, 3), 'non-retryable -> terminal')
})

test('DEFAULT_RETRY_POLICY shape', () => {
  assert.equal(DEFAULT_RETRY_POLICY.baseMs, 2_000)
  assert.equal(DEFAULT_RETRY_POLICY.capMs, 30_000)
  assert.equal(DEFAULT_RETRY_POLICY.strategy, 'exponential')
})

// ── Safe DTO projection ───────────────────────────────────────────────────────

const baseRow = {
  id: 'job1',
  taskType: 'weekly_report',
  status: 'RUNNING' as const,
  attemptsCount: 1,
  maxAttempts: 3,
  result: { summary: 'x' },
  errorCode: null,
  errorMessage: null,
  createdAt: new Date('2026-06-09T00:00:00Z'),
  updatedAt: new Date('2026-06-09T00:01:00Z'),
  startedAt: new Date('2026-06-09T00:00:30Z'),
  finishedAt: null,
  // internal fields that MUST NOT leak through the DTO:
  leasedUntil: new Date(),
  lockedBy: 'worker-7',
  idempotencyKey: 'secretkey',
  inputHash: 'hash',
  chargedLedgerId: null,
}

test('toJobStatusDto exposes only safe fields (no lease/lock/idempotency/inputHash)', () => {
  const dto = toJobStatusDto(baseRow)
  assert.deepEqual(Object.keys(dto).sort(), [
    'attemptsCount', 'createdAt', 'errorCode', 'errorMessage', 'finishedAt',
    'id', 'maxAttempts', 'result', 'startedAt', 'status', 'taskType', 'updatedAt',
  ])
  // explicit: none of the internal fields are present
  for (const leak of ['leasedUntil', 'lockedBy', 'idempotencyKey', 'inputHash', 'chargedLedgerId', 'userId']) {
    assert.ok(!(leak in dto), `DTO must not leak ${leak}`)
  }
})

test('toJobStatusDto only surfaces result when SUCCEEDED', () => {
  assert.deepEqual(toJobStatusDto({ ...baseRow, status: 'RUNNING' }).result, null)
  assert.deepEqual(toJobStatusDto({ ...baseRow, status: 'FAILED' }).result, null)
  assert.deepEqual(toJobStatusDto({ ...baseRow, status: 'SUCCEEDED' }).result, { summary: 'x' })
})
