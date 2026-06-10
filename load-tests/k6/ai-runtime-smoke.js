// load-tests/k6/ai-runtime-smoke.js
// AI-RUNTIME-LOAD-SMOKE-1 — controlled AI Runtime engine smoke (echo-only).
//
// Profile: a short functional phase (create → poll to SUCCEEDED + idempotency
// dedupe) followed by a bounded concurrency phase (create-only; the worker drains
// jobs asynchronously). Targets ONLY worker_skeleton_echo — provider-free,
// non-billable. NEVER enqueues weekly_report (the billable provider task).
//
// Prerequisites (the runbook ai-workspace/qa/ai-runtime-load-smoke-1-runbook.md
// has the full checklist):
//   - BASE_URL → staging/local (NEVER production; the harness refuses production writes).
//   - AUTH_TOKEN (bearer) or LOADTEST_EMAIL + LOADTEST_PASSWORD (env only).
//   - ALLOW_STAGING_WRITES=true (POST /api/ai/jobs is a write).
//   - On the target backend: BOTH AI_RUNTIME_ENABLED=true and AI_RUNTIME_WORKER_ENABLED=true
//     (else POSTs return 503 AI_RUNTIME_DISABLED and the worker never drains jobs),
//     and both AI-Runtime migrations applied.
//
// NOTE on throughput: the create-job limiter (BL-198d: 30 / 15 min / IP) caps job
// creation per source IP and has NO bypass — so the concurrency phase intentionally
// produces EXPECTED 429s after the cap. 429s are counted (ai_smoke_rate_limited) but
// are NOT failures; only 5xx / 503 / unexpected-4xx fail the run.

import { requireNotProductionForWrites, ENVIRONMENT } from './config.js'
import { ensureSession } from './utils/auth.js'
import {
  aiRuntimeEchoFunctional,
  aiRuntimeEchoConcurrency,
  aiRuntimeEchoDedupe,
  aiRuntimeEchoList,
} from './scenarios/ai-runtime-echo.js'

export const options = {
  scenarios: {
    // Phase 1 — functional correctness at low concurrency (stays under the create limiter).
    ai_echo_functional: {
      executor: 'constant-vus',
      vus: 2,
      duration: '1m',
      exec: 'functional',
    },
    // Phase 2 — bounded concurrency / burst (create-only). Starts after phase 1.
    ai_echo_concurrency: {
      executor: 'ramping-vus',
      startVUs: 0,
      startTime: '1m',
      exec: 'concurrency',
      stages: [
        { duration: '30s', target: 15 },
        { duration: '2m', target: 15 },
        { duration: '30s', target: 0 },
      ],
    },
  },
  thresholds: {
    // Hard safety gates — any of these failing fails the smoke.
    ai_smoke_5xx: ['count==0'], // the engine must never 5xx
    ai_smoke_runtime_disabled: ['count==0'], // both gates must be ON for the smoke window
    ai_smoke_unexpected: ['count==0'], // no unexpected 4xx (429 is tracked separately, allowed)
    // Latency budget for job creation (documented; tune per env).
    'http_req_duration{name:POST /api/ai/jobs (echo)}': ['p(95)<2000'],
  },
}

// Lazy per-VU session (bearer via AUTH_TOKEN env, or one cookie login per VU).
let _session = null
function ensureVuSession() {
  if (!_session) _session = ensureSession()
  if (_session.mode === 'none') {
    throw new Error('[ai-smoke] auth required — set AUTH_TOKEN (bearer) or LOADTEST_EMAIL + LOADTEST_PASSWORD')
  }
}

export function setup() {
  // POST /api/ai/jobs is a write → refuse production, require ALLOW_STAGING_WRITES on staging/local.
  requireNotProductionForWrites()
  // Fail fast if auth is not configured, before generating any load.
  const s = ensureSession()
  if (s.mode === 'none') {
    throw new Error('[ai-smoke] auth required — set AUTH_TOKEN or LOADTEST_EMAIL/LOADTEST_PASSWORD')
  }
  return { environment: ENVIRONMENT }
}

export function functional() {
  ensureVuSession()
  aiRuntimeEchoDedupe()
  aiRuntimeEchoFunctional()
  aiRuntimeEchoList()
}

export function concurrency() {
  ensureVuSession()
  aiRuntimeEchoConcurrency()
}
