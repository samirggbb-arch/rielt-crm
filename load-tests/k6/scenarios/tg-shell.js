// load-tests/k6/scenarios/tg-shell.js
// Group H — Telegram Mini App shell ONLY. /tg/auth SPA fallback.
//
// HARD EXCLUSIONS:
//   - No /api/telegram/bot/* endpoints (18 endpoints — cross-tenant bot-secret auth).
//   - No /api/telegram/webhook nor /api/telegram/webhook/test.
//   - No POST /api/auth/telegram-miniapp (requires real Telegram initData HMAC).
//   - No /api/telegram/link-token POST (would mutate link-token table).

import { sleep } from 'k6'
import { BASE_URL } from '../config.js'
import { getHtml, checkResponse } from '../utils/http.js'

export function tgShell() {
  const res = getHtml(`${BASE_URL}/tg/auth`, { tags: { name: 'GET /tg/auth' } })
  checkResponse(res, 'GET /tg/auth', 200)
  sleep(1)
}
