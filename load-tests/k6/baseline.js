// load-tests/k6/baseline.js
// Profile: Baseline — 25–50 VUs / 5–10 minutes. Normal-load characterisation.
//
// Composition:
//   - publicSmoke
//   - authFlow + crmReads
//   - avitoReadonly
//   - tgShell
//   - crmWriteStagingOnly (only if ALLOW_STAGING_WRITES=true AND host is staging/local)
//
// Thresholds aligned with ai-workspace/qa/backend-load-test-plan-1.md §8 (baseline).

import {
  ENVIRONMENT,
  ALLOW_PRODUCTION_READONLY,
  ALLOW_STAGING_WRITES,
  isStaging,
  isLocal,
} from './config.js'
import { publicSmoke } from './scenarios/public-smoke.js'
import { authFlow, canAuth } from './scenarios/auth.js'
import { crmReads } from './scenarios/crm-read.js'
import { avitoReadonly } from './scenarios/avito-readonly.js'
import { tgShell } from './scenarios/tg-shell.js'
import { crmWriteStagingOnly } from './scenarios/crm-write-staging-only.js'

export const options = {
  vus: 25,
  duration: '5m',
  thresholds: {
    // Plan §8 baseline: 5xx < 1%. http_req_failed includes >=400, so allow a bit more.
    http_req_failed: ['rate<0.02'],
    // Common reads p95 < 800ms; analytics/CSV p95 < 2500ms (target < 1500); writes < 1500ms.
    http_req_duration: ['p(95)<2500', 'p(99)<5000'],
  },
}

export function setup() {
  if (ENVIRONMENT === 'production') {
    if (!ALLOW_PRODUCTION_READONLY) {
      throw new Error(
        `[loadtest-safety] Baseline must NOT run against production. ` +
        `Refusing because ALLOW_PRODUCTION_READONLY is not set.`,
      )
    }
    if (ALLOW_STAGING_WRITES) {
      throw new Error(
        `[loadtest-safety] ALLOW_STAGING_WRITES is set on a production host. ` +
        `This combination is illegal; refusing to run.`,
      )
    }
  }
}

const writesEnabled = ALLOW_STAGING_WRITES && (isStaging() || isLocal())

export default function () {
  publicSmoke()
  tgShell()

  if (canAuth()) {
    const r = authFlow()
    if (!r || !r.skipped) {
      crmReads()
      avitoReadonly()
      if (writesEnabled) {
        crmWriteStagingOnly()
      }
    }
  }
}
