// load-tests/k6/scenarios/avito-readonly.js
// Group G — Avito READ-ONLY. Proves the post-BL-210 canonical-barrel resolution
// path works under load (services/avito/index.ts barrel + 12 modules).
//
// HARD EXCLUSIONS — these endpoints are reserved for AVITO-INTEGRATION-SMOKE-1 and
// MUST NOT appear in this scenario. The harness contract test scans this file for
// the absence of any path fragment listed below:
//
//   - oauth/connect            (GET  /api/avito/oauth/connect)        -> real OAuth start
//   - oauth/callback           (GET  /api/avito/oauth/callback)       -> real OAuth callback
//   - import-items             (POST /api/avito/import-items)         -> pulls real listings
//   - publish                  (POST /api/avito/properties/:id/publish)
//   - sync-price               (POST /api/avito/properties/:id/sync-price)
//   - stats                    (GET  /api/avito/properties/:id/stats) -> hits Avito stats API
//   - incoming-message         (POST /api/avito/incoming-message)     -> webhook simulation
//   - feed/                    (GET  /api/avito/feed/:token.xml)      -> public feed token
//
// Real Avito actions are explicitly out of scope for the load-test programme and
// remain owner-deferred per ai-workspace/qa/backend-load-test-plan-1.md §2.

import { sleep, fail } from 'k6'
import { API_BASE_URL } from '../config.js'
import { getJson, checkResponse } from '../utils/http.js'

export function avitoReadonly() {
  // GET /api/avito/account — the only Avito endpoint exercised by load tests.
  // Returns the documented {connected: boolean, ...} envelope; no token leak.
  const res = getJson(`${API_BASE_URL}/avito/account`, {
    tags: { name: 'GET /api/avito/account' },
  })
  if (res.status === 401) fail('[loadtest-auth] GET /api/avito/account 401')
  checkResponse(res, 'GET /api/avito/account', 200)

  sleep(1)
}
