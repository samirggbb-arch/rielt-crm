// load-tests/k6/scenarios/ai-runtime-echo.js
// AI-RUNTIME-LOAD-SMOKE-1 — safe AI Runtime engine smoke.
//
// Targets ONLY the provider-free, non-billable echo task (worker_skeleton_echo).
// It NEVER enqueues weekly_report (the billable provider task) — keeping this
// smoke completely provider-free and charge-free. POST /api/ai/jobs is a write,
// so callers must go through requireNotProductionForWrites() (done in the profile
// setup) — this script can never run writes against production.
//
// Auth + base URL come from env only (see ../config.js / ../utils/auth.js). No
// tokens, cookies, or payloads with PII are ever hardcoded or logged.
//
// Expected responses while the runtime is ENABLED (both gates on):
//   - 200 (idempotent dedupe) / 201 (new job)         → success
//   - 429 (create-job limiter, BL-198d: 30 / 15 min / IP) → EXPECTED, rate-limited
// Any 5xx, or a 503 (AI_RUNTIME_DISABLED — runtime not enabled), is a failure.

import { check, sleep } from 'k6'
import { Counter } from 'k6/metrics'
import { API_BASE_URL, RUN_ID, ENVIRONMENT } from '../config.js'
import { postJson, getJson } from '../utils/http.js'

export const ECHO_TASK_TYPE = 'worker_skeleton_echo'

// Custom metrics — thresholds in the profile assert 5xx == 0 and unexpected == 0.
export const aiSmoke5xx = new Counter('ai_smoke_5xx')
export const aiSmokeRuntimeDisabled = new Counter('ai_smoke_runtime_disabled')
export const aiSmokeUnexpected = new Counter('ai_smoke_unexpected')
export const aiSmokeCreated = new Counter('ai_smoke_created')
export const aiSmokeRateLimited = new Counter('ai_smoke_rate_limited')
export const aiSmokeDeduped = new Counter('ai_smoke_deduped')

const TERMINAL_STATUSES = ['SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']

function classifyCreate(res) {
  if (res.status >= 500) {
    aiSmoke5xx.add(1)
    return 'server_error'
  }
  if (res.status === 503) {
    // AI_RUNTIME_DISABLED — the runtime gate is off; the smoke must run with it on.
    aiSmokeRuntimeDisabled.add(1)
    return 'runtime_disabled'
  }
  if (res.status === 429) {
    aiSmokeRateLimited.add(1)
    return 'rate_limited'
  }
  if (res.status === 200 || res.status === 201) {
    aiSmokeCreated.add(1)
    return 'created'
  }
  aiSmokeUnexpected.add(1)
  return 'unexpected'
}

/** Create one echo job with a unique idempotency key. Returns the parsed job id or null. */
export function aiRuntimeEchoCreate() {
  const idempotencyKey = `${RUN_ID}-echo-${__VU}-${__ITER}`
  const res = postJson(`${API_BASE_URL}/ai/jobs`, {
    taskType: ECHO_TASK_TYPE,
    idempotencyKey,
    payload: { smoke: true, runId: RUN_ID },
  }, { tags: { name: 'POST /api/ai/jobs (echo)' } })

  const kind = classifyCreate(res)
  check(res, {
    'POST /ai/jobs: no 5xx': () => kind !== 'server_error',
    'POST /ai/jobs: runtime enabled (not 503)': () => kind !== 'runtime_disabled',
    'POST /ai/jobs: created or rate-limited (no unexpected 4xx)': () => kind === 'created' || kind === 'rate_limited',
  })

  if (kind !== 'created') return null
  // Body is the safe DTO (id/taskType/status/...). Never contains secrets.
  let body
  try { body = res.json() } catch { return null }
  return body && body.id ? body.id : null
}

/** Idempotency check: same key twice → the second is a dedupe (same id, deduped flag). */
export function aiRuntimeEchoDedupe() {
  const idempotencyKey = `${RUN_ID}-dedupe-${__VU}`
  const payload = { taskType: ECHO_TASK_TYPE, idempotencyKey, payload: { smoke: true, runId: RUN_ID } }
  const first = postJson(`${API_BASE_URL}/ai/jobs`, payload, { tags: { name: 'POST /api/ai/jobs (dedupe-1)' } })
  if (classifyCreate(first) !== 'created') return
  const second = postJson(`${API_BASE_URL}/ai/jobs`, payload, { tags: { name: 'POST /api/ai/jobs (dedupe-2)' } })
  const k2 = classifyCreate(second)
  if (k2 !== 'created') return
  let a, b
  try { a = first.json(); b = second.json() } catch { return }
  const sameId = a && b && a.id === b.id
  if (sameId && b.deduped === true) aiSmokeDeduped.add(1)
  check(second, {
    'dedupe: same job id for repeated idempotencyKey': () => Boolean(sameId),
    'dedupe: second create flagged deduped': () => b.deduped === true,
  })
}

/** Bounded poll of a job until terminal. Read-only; never charges. Returns the DTO or null. */
export function aiRuntimeEchoPoll(jobId, maxAttempts = 12, gapSeconds = 0.5) {
  if (!jobId) return null
  for (let i = 0; i < maxAttempts; i += 1) {
    const res = getJson(`${API_BASE_URL}/ai/jobs/${jobId}`, { tags: { name: 'GET /api/ai/jobs/:id' } })
    if (res.status >= 500) { aiSmoke5xx.add(1); return null }
    if (res.status !== 200) return null
    let body
    try { body = res.json() } catch { return null }
    if (body && TERMINAL_STATUSES.indexOf(body.status) !== -1) {
      check(res, {
        'echo job reached SUCCEEDED': () => body.status === 'SUCCEEDED',
        'echo job result has no charge fields (safe DTO)': () => body.chargedLedgerId === undefined,
      })
      return body
    }
    sleep(gapSeconds)
  }
  return null // still QUEUED/RUNNING within the window (e.g. worker gate off) — caller documents
}

/** List own jobs — shape check only, read-only. */
export function aiRuntimeEchoList() {
  const res = getJson(`${API_BASE_URL}/ai/jobs?limit=20`, { tags: { name: 'GET /api/ai/jobs' } })
  if (res.status >= 500) { aiSmoke5xx.add(1); return }
  check(res, {
    'GET /ai/jobs: 200': (r) => r.status === 200,
    'GET /ai/jobs: returns a jobs array': (r) => {
      try { return Array.isArray(r.json('jobs')) } catch { return false }
    },
  })
}

/** Functional iteration: create → poll to terminal. */
export function aiRuntimeEchoFunctional() {
  const id = aiRuntimeEchoCreate()
  if (id) aiRuntimeEchoPoll(id)
}

/** Concurrency iteration: create only (worker drains asynchronously). Tolerates the limiter. */
export function aiRuntimeEchoConcurrency() {
  aiRuntimeEchoCreate()
}

export function envLabel() {
  return ENVIRONMENT
}
