// load-tests/k6/soak.js
// Profile: Soak — 25–50 VUs / 30–60 minutes. Memory / connection leak detection.
//
// Composition: read-heavy authenticated flows + the public smoke baseline.
// Writes are DISABLED in soak by default; do NOT enable on long runs without owner sign-off.

import { ENVIRONMENT, ALLOW_PRODUCTION_READONLY } from './config.js'
import { publicSmoke } from './scenarios/public-smoke.js'
import { authFlow, canAuth } from './scenarios/auth.js'
import { crmReads } from './scenarios/crm-read.js'
import { avitoReadonly } from './scenarios/avito-readonly.js'
import { tgShell } from './scenarios/tg-shell.js'

export const options = {
  vus: 25,
  duration: '30m',
  thresholds: {
    // Plan §8 soak: 5xx < 0.1%. http_req_failed includes >=400.
    http_req_failed: ['rate<0.01'],
    // Soak: tight steady-state target.
    http_req_duration: ['p(95)<2000', 'p(99)<4000'],
  },
}

export function setup() {
  if (ENVIRONMENT === 'production') {
    if (!ALLOW_PRODUCTION_READONLY) {
      throw new Error(
        `[loadtest-safety] Soak must NOT run against production. ` +
        `Refusing because ALLOW_PRODUCTION_READONLY is not set.`,
      )
    }
    throw new Error(
      `[loadtest-safety] Soak profile is too long for production. ` +
      `Production load testing is limited to the §6 tiny read-only smoke (smoke.js, 1–5 VUs / 1–2 min).`,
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
  // Writes intentionally NOT included by default. To enable a very low-rate write trickle
  // for memory-leak detection, open a separate scoped task block — do NOT change this file.
}
