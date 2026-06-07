// load-tests/k6/scenarios/crm-read.js
// Groups C + D — authenticated CRM read endpoints. Requires a session.
//
// A 401 here is NOT an acceptable result — it means the auth scenario failed and
// the harness is incorrectly classifying state. We fail the iteration explicitly.

import { sleep, fail } from 'k6'
import { API_BASE_URL } from '../config.js'
import { getJson, checkResponse } from '../utils/http.js'

const READ_ENDPOINTS = [
  { path: '/clients?limit=10',              name: 'GET /api/clients?limit=10' },
  { path: '/deals?limit=10',                name: 'GET /api/deals?limit=10' },
  { path: '/tasks',                         name: 'GET /api/tasks' },
  { path: '/properties?limit=10',           name: 'GET /api/properties?limit=10' },
  { path: '/analytics',                     name: 'GET /api/analytics' },
  { path: '/settings',                      name: 'GET /api/settings' },
  // ai.routes.ts mounts router.get('/balance') — full path is /api/ai/balance.
  { path: '/ai/balance',                    name: 'GET /api/ai/balance' },
]

export function crmReads() {
  for (const ep of READ_ENDPOINTS) {
    const res = getJson(`${API_BASE_URL}${ep.path}`, { tags: { name: ep.name } })
    if (res.status === 401) {
      // Fail loudly — the harness is meant to run authenticated. A silent 401
      // would let writes/reads pass while measuring nothing real.
      fail(`[loadtest-auth] ${ep.name} returned 401 — session not authenticated`)
    }
    checkResponse(res, ep.name, 200)
  }
  sleep(1)
}
