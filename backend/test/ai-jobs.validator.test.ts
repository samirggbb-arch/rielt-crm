import assert from 'node:assert/strict'
import { test } from 'node:test'

// AI-RUNTIME-JOB-API-1 / BL-198d — AI job API validator unit tests.
// Pure (Zod only): no DB, no provider, no adapter. Proves the create/list
// request validators accept the single allowed taskType, reject everything
// (worker_skeleton_echo + weekly_report), reject unknown types, bound inputs.

import {
  validateCreateAiJobBody,
  validateListAiJobsQuery,
  AiJobApiValidationError,
  ALLOWED_AI_JOB_TASK_TYPES,
  MAX_AI_JOB_PAYLOAD_BYTES,
} from '../src/validators/ai-jobs.validator'

// ── allow-list ────────────────────────────────────────────────────────────────

test('allow-list is worker_skeleton_echo + weekly_report (WEEKLY-REPORT-RUNNER-1 enabled it)', () => {
  assert.deepEqual([...ALLOWED_AI_JOB_TASK_TYPES], ['worker_skeleton_echo', 'weekly_report'])
})

// ── create body ────────────────────────────────────────────────────────────────

test('create: accepts worker_skeleton_echo with no payload', () => {
  const out = validateCreateAiJobBody({ taskType: 'worker_skeleton_echo' })
  assert.equal(out.taskType, 'worker_skeleton_echo')
})

test('create: accepts optional payload / idempotencyKey / priority / runAfter', () => {
  const out = validateCreateAiJobBody({
    taskType: 'worker_skeleton_echo',
    payload: { sample: true },
    idempotencyKey: 'abcd-1234-key',
    priority: 5,
    runAfter: '2026-06-10T10:00:00.000Z',
  })
  assert.equal(out.priority, 5)
  assert.equal(out.idempotencyKey, 'abcd-1234-key')
  assert.deepEqual(out.payload, { sample: true })
})

test('create: accepts weekly_report (now an allowed billable task — billing preflight gates it in the controller)', () => {
  const out = validateCreateAiJobBody({ taskType: 'weekly_report', payload: { rangeDays: 7 } })
  assert.equal(out.taskType, 'weekly_report')
})

test('create: still rejects an unknown taskType', () => {
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'monthly_report' }),
    (err: unknown) => err instanceof AiJobApiValidationError && err.details.length > 0,
  )
})

test('create: rejects unknown taskType', () => {
  assert.throws(() => validateCreateAiJobBody({ taskType: 'do_something_huge' }), AiJobApiValidationError)
})

test('create: rejects missing taskType', () => {
  assert.throws(() => validateCreateAiJobBody({ payload: {} }), AiJobApiValidationError)
})

test('create: rejects an oversized payload (> 16 KB)', () => {
  const big = { blob: 'x'.repeat(MAX_AI_JOB_PAYLOAD_BYTES + 100) }
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'worker_skeleton_echo', payload: big }),
    AiJobApiValidationError,
  )
})

test('create: rejects too-short idempotencyKey', () => {
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'worker_skeleton_echo', idempotencyKey: 'short' }),
    AiJobApiValidationError,
  )
})

test('create: rejects out-of-bounds / non-integer priority', () => {
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'worker_skeleton_echo', priority: 9999 }),
    AiJobApiValidationError,
  )
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'worker_skeleton_echo', priority: 1.5 }),
    AiJobApiValidationError,
  )
})

test('create: rejects non-ISO runAfter', () => {
  assert.throws(
    () => validateCreateAiJobBody({ taskType: 'worker_skeleton_echo', runAfter: 'tomorrow' }),
    AiJobApiValidationError,
  )
})

// ── list query ──────────────────────────────────────────────────────────────────

test('list: empty query is valid (all filters optional)', () => {
  const out = validateListAiJobsQuery({})
  assert.equal(out.limit, undefined)
  assert.equal(out.status, undefined)
})

test('list: coerces limit string and bounds it', () => {
  assert.equal(validateListAiJobsQuery({ limit: '10' }).limit, 10)
  assert.throws(() => validateListAiJobsQuery({ limit: '0' }), AiJobApiValidationError)
  assert.throws(() => validateListAiJobsQuery({ limit: '101' }), AiJobApiValidationError)
})

test('list: accepts a valid status filter, rejects an invalid one', () => {
  assert.equal(validateListAiJobsQuery({ status: 'QUEUED' }).status, 'QUEUED')
  assert.throws(() => validateListAiJobsQuery({ status: 'NOPE' }), AiJobApiValidationError)
})

test('list: passes through taskType and beforeId', () => {
  const out = validateListAiJobsQuery({ taskType: 'worker_skeleton_echo', beforeId: 'job_123' })
  assert.equal(out.taskType, 'worker_skeleton_echo')
  assert.equal(out.beforeId, 'job_123')
})
