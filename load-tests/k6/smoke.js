// load-tests/k6/smoke.js
// Profile: Smoke — 5–10 VUs / 1–2 minutes. Sanity-check scripts before bigger profiles.
//
// Composition:
//   - publicSmoke (always)
//   - authFlow + crmReads (only if credentials provided)
//   - avitoReadonly (only if credentials provided)
//   - tgShell (always)
//
// Thresholds aligned with ai-workspace/qa/backend-load-test-plan-1.md §8 (smoke).

import { ENVIRONMENT, ALLOW_PRODUCTION_READONLY } from './config.js'
import { publicSmoke } from './scenarios/public-smoke.js'
import { authFlow, canAuth } from './scenarios/auth.js'
import { crmReads } from './scenarios/crm-read.js'
import { avitoReadonly } from './scenarios/avito-readonly.js'
import { tgShell } from './scenarios/tg-shell.js'

export const options = {
  vus: 5,
  duration: '1m',
  thresholds: {
    // Plan §8: 5xx = 0 for smoke. http_req_failed includes >=400, so keep this very low.
    http_req_failed: ['rate<0.05'],
    // Plan §8 health p95 < 300ms; CRM reads p95 < 800ms; writes excluded from smoke.
    http_req_duration: ['p(95)<800', 'p(99)<2500'],
  },
}

export function setup() {
  if (ENVIRONMENT === 'production' && !ALLOW_PRODUCTION_READONLY) {
    throw new Error(
      `[loadtest-safety] BASE_URL resolved to production but ALLOW_PRODUCTION_READONLY is not set. ` +
      `Refusing to run.`,
    )
  }
}

export default function () {
  publicSmoke()
  tgShell()
  if (canAuth()) {
    const r = authFlow()
    if (!r || !r.skipped) {
      crmReads()
      avitoReadonly()
    }
  }
}
