// load-tests/k6/scenarios/public-smoke.js
// Group A — unauthenticated SPA shell + /api/health. Always safe to run.

import { sleep } from 'k6'
import { BASE_URL, API_BASE_URL } from '../config.js'
import { getJson, getHtml, checkResponse } from '../utils/http.js'

export function publicSmoke() {
  // /api/health — JSON; trivial.
  const healthRes = getJson(`${API_BASE_URL}/health`, { tags: { name: 'GET /api/health' } })
  checkResponse(healthRes, 'GET /api/health', 200)

  // SPA shell routes — served via SPA fallback.
  const rootRes = getHtml(`${BASE_URL}/`, { tags: { name: 'GET /' } })
  checkResponse(rootRes, 'GET /', 200)

  const dashRes = getHtml(`${BASE_URL}/app/dashboard`, { tags: { name: 'GET /app/dashboard' } })
  checkResponse(dashRes, 'GET /app/dashboard', 200)

  const intRes = getHtml(`${BASE_URL}/app/integrations`, { tags: { name: 'GET /app/integrations' } })
  checkResponse(intRes, 'GET /app/integrations', 200)

  const tgRes = getHtml(`${BASE_URL}/tg/auth`, { tags: { name: 'GET /tg/auth' } })
  checkResponse(tgRes, 'GET /tg/auth', 200)

  sleep(1)
}
