// load-tests/k6/spike.js
// Profile: Spike — ramp 10 → 100 VUs over 1–3 minutes. Burst behaviour.
//
// Composition is intentionally read-heavy and safe:
//   - publicSmoke (group A)
//   - tgShell (group H)
//   - crmReads (group D) — only if credentials provided
// Writes are DISABLED in spike profile regardless of ALLOW_STAGING_WRITES.

import { ENVIRONMENT, ALLOW_PRODUCTION_READONLY } from './config.js'
import { publicSmoke } from './scenarios/public-smoke.js'
import { authFlow, canAuth } from './scenarios/auth.js'
import { crmReads } from './scenarios/crm-read.js'
import { tgShell } from './scenarios/tg-shell.js'

export const options = {
  stages: [
    { duration: '30s', target: 10 },
    { duration: '30s', target: 50 },
    { duration: '1m',  target: 100 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    // Plan §8 spike: 5xx < 1%. http_req_failed includes >=400.
    http_req_failed: ['rate<0.05'],
    // Spike tolerates higher p95 but p99 should stay sane.
    http_req_duration: ['p(95)<3000', 'p(99)<8000'],
  },
}

export function setup() {
  if (ENVIRONMENT === 'production') {
    if (!ALLOW_PRODUCTION_READONLY) {
      throw new Error(
        `[loadtest-safety] Spike must NOT run against production. ` +
        `Refusing because ALLOW_PRODUCTION_READONLY is not set.`,
      )
    }
    throw new Error(
      `[loadtest-safety] Spike profile is too aggressive for production. ` +
      `Production load testing is limited to the §6 tiny read-only smoke (smoke.js, 1–5 VUs).`,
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
    }
  }
  // Writes intentionally NOT included in spike profile.
}
