import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Telegram backend contract tests (TELEGRAM-BACKEND-QA-1 — closes audit R4)
//
// `telegram.routes.ts` (20 endpoints: 3 user-auth + 16 bot-secret + 2 webhook
//   incl. /webhook/test for non-prod),
// `telegram.controller.ts` (335 строк), `telegram.service.ts` (821 строк),
// `telegramInitData.ts` (HMAC SHA-256 verify, уже covered отдельно в
//   telegramInitData.test.ts).
// Mini App auth handler `telegramMiniAppAuth` живёт в `auth.controller.ts:110`.
//
// Existing coverage avoided:
//   - telegram-intake.contract.test.ts (28+ tests): hasBotAccess on each bot
//     handler, user-auth routes mount authMiddleware, /webhook/test non-prod
//     guard, linkChatByToken validity/atomic/normalize, createLeadFromTelegram
//     resolves user via findSettings, AI intake spend invariants, bot.js secrets
//   - telegramInitData.test.ts (4 tests): HMAC accept/reject/tampered/expired
//   - ai-intake.test.ts / ai-credits.service.test.ts / ai-ledger.contract.test.ts
//     / claude.service.test.ts (86 tests на AI ledger including Telegram path)
//
// This file focuses на:
//   - webhook auth (separate header `x-telegram-bot-api-secret-token`),
//     sendStatus(200) before async handler (Telegram non-blocking),
//     handleBotWebhook @deprecated marker (ADR-009)
//   - rate-limit bypass design lock (app.ts mount order + explanatory comment)
//   - pending endpoint cross-tenant boundary (bot trusted; response shape whitelist)
//   - AI balance response shape (no provider keys leak)
//   - Mini App auth controller (initData type guard, SAFE_INIT_DATA_ERRORS
//     whitelist, lookup user via userSettings.telegramChatId — server-resolved)
//   - bot rent actions: chatId → settings.userId resolution (never trust body)
//   - logging hygiene (service 0 console.*, controller ≤2 documented F1)
//
// ⚠️ Documented findings (P3, NOT fixed, out of scope test-only блока):
//   F1 — controller.ts L34 + L49 имеют `console.error(...)` в status и
//        createToken handlers. Нарушение Section 13 architecture rules
//        (use logger). Future: TELEGRAM-LOGGER-MIGRATE-1.
//   F2 — pending-reminders/post-showing/follow-ups endpoints CROSS-TENANT
//        by design (bot polls aggregated queue across all users for delivery).
//        Защищены только bot secret. Trusted-server design choice — bot
//        is server-side process, не browser. Documented; no fix needed.
//   F3 — pending endpoints mark `reminderSent: true` / `followUpSentAt: now`
//        BEFORE actual Telegram delivery. If bot crashes between API call and
//        Telegram send, reminder lost. Known idempotency-vs-retry trade-off.
//        Future: TELEGRAM-REMINDER-RETRY-1 (optional, low priority).
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const ROUTE_SRC = readBackend('src/routes/telegram.routes.ts')
const CTRL_SRC = readBackend('src/controllers/telegram.controller.ts')
const SERVICE_SRC = readBackend('src/services/telegram.service.ts')
const APP_SRC = readBackend('src/app.ts')
const AUTH_CTRL_SRC = readBackend('src/controllers/auth.controller.ts')

// ── A. Webhook auth + design ─────────────────────────────────────────────────

test('telegram.controller.ts telegramWebhookAuthorized: env TELEGRAM_BOT_SECRET + header x-telegram-bot-api-secret-token (другой header чем bot routes)', () => {
  const fnMatch = CTRL_SRC.match(/function\s+telegramWebhookAuthorized[\s\S]*?\n\}/)
  assert.ok(fnMatch, 'telegramWebhookAuthorized helper должен существовать')
  const fnSrc = fnMatch![0]
  assert.ok(/process\.env\.TELEGRAM_BOT_SECRET/.test(fnSrc), 'webhook auth должен читать TELEGRAM_BOT_SECRET env')
  assert.ok(
    /req\.headers\[\s*['"]x-telegram-bot-api-secret-token['"]\s*\]/.test(fnSrc),
    'webhook auth должен читать header "x-telegram-bot-api-secret-token" (per Telegram spec, отличается от bot routes "x-telegram-bot-secret")',
  )
  assert.ok(/if\s*\(\s*!\s*secret\s*\)/.test(fnSrc), 'webhook auth должен returns false если env secret не задан')
})

test('telegram.controller.ts botWebhook: webhook auth ПЕРЕД любой обработкой; 401 на failed auth', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+botWebhook[\s\S]*?\n\}/)![0]
  const authIdx = fn.search(/telegramWebhookAuthorized\s*\(/)
  const handlerIdx = fn.search(/telegramService\.handleBotWebhook\s*\(/)
  assert.ok(authIdx > 0, 'botWebhook должен вызвать telegramWebhookAuthorized()')
  assert.ok(handlerIdx > 0, 'botWebhook должен вызвать handleBotWebhook')
  assert.ok(authIdx < handlerIdx, `webhook auth должен предшествовать handler; auth@${authIdx} handler@${handlerIdx}`)
  assert.ok(/res\.status\(\s*401\s*\)/.test(fn), 'botWebhook должен returns 401 при failed auth')
})

test('telegram.controller.ts botWebhook: res.sendStatus(200) ПЕРЕД async handleBotWebhook (anti-block Telegram retry)', () => {
  // Telegram retry-pings webhook if response > 60s. sendStatus(200) ДО async
  // handler гарантирует, что медленная обработка update не вызывает retry storm.
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+botWebhook[\s\S]*?\n\}/)![0]
  const sendStatusIdx = fn.search(/res\.sendStatus\(\s*200\s*\)/)
  const handlerIdx = fn.search(/await\s+telegramService\.handleBotWebhook\s*\(/)
  assert.ok(sendStatusIdx > 0, 'botWebhook должен вызывать res.sendStatus(200)')
  assert.ok(handlerIdx > 0, 'botWebhook должен вызывать await handleBotWebhook')
  assert.ok(
    sendStatusIdx < handlerIdx,
    `sendStatus(200) должен предшествовать await handleBotWebhook; sendStatus@${sendStatusIdx} handler@${handlerIdx}`,
  )
})

test('telegram.controller.ts botWebhookTest: тоже требует telegramWebhookAuthorized (не bypass)', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+botWebhookTest[\s\S]*?\n\}/)![0]
  assert.ok(
    /telegramWebhookAuthorized\s*\(/.test(fn),
    'botWebhookTest должен тоже вызывать telegramWebhookAuthorized (test endpoint не должен bypass auth)',
  )
  assert.ok(/res\.status\(\s*401\s*\)/.test(fn), 'botWebhookTest должен returns 401 на fail')
})

test('telegram.service.ts handleBotWebhook: @deprecated marker (ADR-009 — polling bot.js replaced webhook commands)', () => {
  // ADR-009 2026-05-22: command delivery перенесён в polling bot.js.
  // Webhook остаётся только для legacy push notifications. Marker защищает
  // от случайного добавления нового command handler в backend webhook.
  const fnRegion = SERVICE_SRC.match(/\/\*\*[\s\S]*?@deprecated[\s\S]*?\*\/[\s\S]{0,80}?export\s+async\s+function\s+handleBotWebhook/)
  assert.ok(
    fnRegion,
    'handleBotWebhook должен иметь @deprecated JSDoc marker со ссылкой на ADR-009 (см. ai-workspace/architecture/* — webhook command path заменён на polling bot)',
  )
})

// ── B. Rate-limit bypass design ──────────────────────────────────────────────

test('app.ts: /api/telegram routes mounted ДО global rateLimit (намеренный bypass для Telegram IPs)', () => {
  const telegramMountIdx = APP_SRC.search(/app\.use\(\s*['"]\/api\/telegram['"]/)
  const rateLimitIdx = APP_SRC.search(/app\.use\(\s*rateLimit\(/)
  assert.ok(telegramMountIdx > 0, 'app.ts должен mount /api/telegram routes')
  assert.ok(rateLimitIdx > 0, 'app.ts должен иметь global rateLimit middleware')
  assert.ok(
    telegramMountIdx < rateLimitIdx,
    `/api/telegram должен быть mounted ДО global rateLimit; telegram@${telegramMountIdx} rateLimit@${rateLimitIdx}`,
  )
})

test('app.ts: documented comment объясняет WHY telegram bypass rate-limit (lock design intent)', () => {
  // Дизайн bypass intentional: Telegram servers разделяют небольшое число IPs;
  // rate-limit IP-based silently заблокирует все incoming bot messages.
  // Bot endpoints self-authenticate через secret headers.
  // Этот тест защищает от случайного удаления комментария + перемещения mount order.
  const mustExplain = [
    /Telegram servers/i,
    /silently\s+drop|rate-limit/i,
    /(x-telegram-bot-secret|x-telegram-bot-api-secret-token|secret\s+header)/i,
  ]
  for (const re of mustExplain) {
    assert.ok(
      re.test(APP_SRC),
      `app.ts должен содержать explanatory comment про telegram rate-limit bypass (matching ${re})`,
    )
  }
})

// ── C. Bot-secret pending endpoints ──────────────────────────────────────────

test('telegram.controller.ts: pending-* handlers (3) все вызывают hasBotAccess первым (cross-tenant data поэтому критично)', () => {
  // Эти 3 endpoints CROSS-TENANT by design: возвращают showings/deals со всех
  // users для bot to deliver. Защищены только bot secret. Любое regression
  // в auth check откроет cross-tenant leak.
  const pendingHandlers = ['botPendingReminders', 'botPendingPostShowing', 'botPendingFollowUps']
  for (const handler of pendingHandlers) {
    const fn = CTRL_SRC.match(new RegExp(`export\\s+async\\s+function\\s+${handler}[\\s\\S]*?\\n\\}`))![0]
    const authIdx = fn.search(/hasBotAccess\s*\(/)
    const serviceIdx = fn.search(/await\s+telegramService\./)
    assert.ok(authIdx > 0, `${handler} должен вызвать hasBotAccess()`)
    assert.ok(
      authIdx < serviceIdx || serviceIdx === -1,
      `${handler}: hasBotAccess должен предшествовать service call; auth@${authIdx} service@${serviceIdx}`,
    )
  }
})

test('telegram.service.ts pending-* response shape: только safe fields (нет email/password/apiKey leakage)', () => {
  // Whitelisted fields в .map(...) выводе:
  //   listPendingShowingReminders: showingId, dealId, chatId, dealTitle, clientName,
  //     propertyAddress, scheduledAt
  //   listPendingPostShowingPrompts: showingId, dealId, chatId, dealTitle, clientName
  //   listPendingFollowUps: dealId, chatId, dealTitle, clientName, silentDays
  const fns = ['listPendingShowingReminders', 'listPendingPostShowingPrompts', 'listPendingFollowUps']
  const forbiddenInResponse = ['email', 'password', 'apiKey', 'api_key', 'access_token', 'refresh_token']
  for (const name of fns) {
    const fnIdx = SERVICE_SRC.search(new RegExp(`export\\s+async\\s+function\\s+${name}`))
    assert.ok(fnIdx > 0, `${name} должен существовать`)
    const fnEnd = SERVICE_SRC.indexOf('export async function', fnIdx + 30)
    const fnSrc = SERVICE_SRC.slice(fnIdx, fnEnd > 0 ? fnEnd : undefined)
    // Найти return-statement (map результат) и проверить shape
    const mapMatch = fnSrc.match(/\.map\(\([^)]*\)\s*=>\s*\(\{([\s\S]*?)\}\)\s*\)/)
    if (!mapMatch) continue // некоторые могут не иметь .map (если return другой формой) — пропустим
    const shape = mapMatch[1]
    for (const field of forbiddenInResponse) {
      assert.ok(
        !new RegExp(`\\b${field}\\b\\s*:`).test(shape),
        `${name} response shape не должен включать "${field}". Shape: ${shape.slice(0, 200)}`,
      )
    }
  }
})

test('telegram.service.ts pending-* фильтруют user.settings?.telegramChatId (только users с подключённым TG)', () => {
  // Бот не имеет смысла delivery без telegramChatId. Кроме того, response
  // содержит chatId — null leakage привёл бы к "broken pipe" + потенциально
  // exposure user_id (через индексы по data).
  const fns = ['listPendingShowingReminders', 'listPendingPostShowingPrompts', 'listPendingFollowUps']
  for (const name of fns) {
    const fnIdx = SERVICE_SRC.search(new RegExp(`export\\s+async\\s+function\\s+${name}`))
    const fnEnd = SERVICE_SRC.indexOf('export async function', fnIdx + 30)
    const fnSrc = SERVICE_SRC.slice(fnIdx, fnEnd > 0 ? fnEnd : undefined)
    assert.ok(
      /\.filter\([^)]*\.user\.settings\??\.telegramChatId/.test(fnSrc) ||
        /\.user\.settings\??\.telegramChatId/.test(fnSrc),
      `${name} должен фильтровать по user.settings.telegramChatId (только подключённые users)`,
    )
  }
})

// ── D. AI balance endpoint ───────────────────────────────────────────────────

test('telegram.controller.ts botGetAiBalance: bot secret + chatId required (400/401 guard)', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+botGetAiBalance[\s\S]*?\n\}/)![0]
  assert.ok(/hasBotAccess\s*\(/.test(fn), 'botGetAiBalance должен вызывать hasBotAccess')
  assert.ok(/chatId/.test(fn) && /res\.status\(\s*400\s*\)/.test(fn), 'botGetAiBalance должен требовать chatId с 400-fallback')
})

test('telegram.service.ts getAiBalanceForChat: response shape whitelist — никаких provider secrets', () => {
  const fnIdx = SERVICE_SRC.search(/export\s+async\s+function\s+getAiBalanceForChat/)
  const fnEnd = SERVICE_SRC.indexOf('export async function', fnIdx + 30)
  const fnSrc = SERVICE_SRC.slice(fnIdx, fnEnd > 0 ? fnEnd : undefined)
  const returnMatch = fnSrc.match(/return\s*\{([\s\S]*?)\}/)
  assert.ok(returnMatch, 'getAiBalanceForChat должен иметь return statement')
  const shape = returnMatch![1]
  const expected = ['monthlyLimit', 'monthlyUsed', 'monthlyRemaining', 'purchasedBalance', 'totalAvailable', 'resetInDays', 'isAiBlocked']
  for (const field of expected) {
    // accept either explicit `field: value` или shorthand `field` (terminated by , } или newline)
    const re = new RegExp(`\\b${field}\\b\\s*(?::|[,}\\n])`)
    assert.ok(re.test(shape), `getAiBalanceForChat response должен содержать поле "${field}". Shape: ${shape.slice(0, 200)}`)
  }
  const forbidden = ['apiKey', 'api_key', 'access_token', 'refresh_token', 'ANTHROPIC', 'AI_GATEWAY_SHARED_SECRET', 'password']
  for (const field of forbidden) {
    assert.ok(
      !new RegExp(`\\b${field}\\b\\s*(?::|[,}\\n])`).test(shape),
      `getAiBalanceForChat response не должен leak "${field}". Shape: ${shape.slice(0, 200)}`,
    )
  }
})

// ── E. Mini App auth controller (телеграмMiniAppAuth в auth.controller.ts) ──

test('auth.controller.ts telegramMiniAppAuth: валидирует initData type === string (400 на missing/wrong type)', () => {
  const fn = AUTH_CTRL_SRC.match(/export\s+async\s+function\s+telegramMiniAppAuth[\s\S]*?\n\}/)![0]
  assert.ok(
    /typeof\s+initData\s*!==\s*['"]string['"]/.test(fn) || /!\s*initData\s*\|\|\s*typeof\s+initData\s*!==\s*['"]string['"]/.test(fn),
    'telegramMiniAppAuth должен валидировать typeof initData === "string"',
  )
  assert.ok(/res\.status\(\s*400\s*\)\.json\(\s*\{\s*error\s*:\s*['"]INIT_DATA_REQUIRED['"]/.test(fn), 'должен returns 400 INIT_DATA_REQUIRED')
})

test('auth.controller.ts telegramMiniAppAuth: использует verifyTelegramInitData + whitelist SAFE_INIT_DATA_ERRORS (не leak unsafe codes)', () => {
  const fn = AUTH_CTRL_SRC.match(/export\s+async\s+function\s+telegramMiniAppAuth[\s\S]*?\n\}/)![0]
  assert.ok(/verifyTelegramInitData\s*\(/.test(fn), 'должен вызывать verifyTelegramInitData')
  assert.ok(
    /SAFE_INIT_DATA_ERRORS\.has\(/.test(fn),
    'должен whitelist error codes через SAFE_INIT_DATA_ERRORS.has(...) — не leak unsafe internal codes (e.g. crypto details)',
  )
  // SAFE_INIT_DATA_ERRORS set должен быть defined
  assert.ok(
    /const\s+SAFE_INIT_DATA_ERRORS\s*=\s*new\s+Set\(/.test(AUTH_CTRL_SRC),
    'SAFE_INIT_DATA_ERRORS должен быть defined в auth.controller.ts',
  )
})

test('auth.controller.ts telegramMiniAppAuth: lookup user через userSettings.telegramChatId (server-resolved); response — только safe fields', () => {
  const fn = AUTH_CTRL_SRC.match(/export\s+async\s+function\s+telegramMiniAppAuth[\s\S]*?\n\}/)![0]
  // userId resolution: userSettings.findFirst by telegramChatId (НЕ доверять telegramUserId как ownership напрямую)
  assert.ok(
    /prisma\.userSettings\.findFirst[\s\S]{0,200}?telegramChatId\s*:\s*String\(telegramUserId\)/.test(fn),
    'telegramMiniAppAuth должен lookup user через userSettings.telegramChatId (server-resolved); telegramUserId сам по себе — не ownership',
  )
  // Response shape — только safe fields (userId, email, fullName)
  const responseMatch = fn.match(/res\.json\(\s*\{([^}]*)\}/)
  assert.ok(responseMatch, 'должен иметь res.json(...) с user info')
  const shape = responseMatch![1]
  for (const safe of ['userId', 'email', 'fullName']) {
    assert.ok(new RegExp(`\\b${safe}\\b\\s*:`).test(shape), `response должен содержать "${safe}"`)
  }
  for (const forbidden of ['password', 'apiKey', 'api_key', 'token']) {
    assert.ok(
      !new RegExp(`\\b${forbidden}\\b\\s*:`).test(shape),
      `response не должен leak "${forbidden}". Shape: ${shape}`,
    )
  }
  // 404 на TELEGRAM_NOT_LINKED (не linked Telegram → нет CRM user)
  assert.ok(
    /TELEGRAM_NOT_LINKED/.test(fn),
    'telegramMiniAppAuth должен returns TELEGRAM_NOT_LINKED если user не привязал Telegram (предотвращает auto-signup из любого Telegram update)',
  )
})

// ── F. Bot rent actions ──────────────────────────────────────────────────────

test('telegram.service.ts rent actions: каждая (performRentAction/patchRentStage/scheduleShowing) от Telegram резолвит userId через findSettingsByChatId (никогда не из body)', () => {
  const fns = ['performRentActionFromTelegram', 'patchRentStageFromTelegram', 'scheduleShowingFromTelegram']
  for (const name of fns) {
    const fnIdx = SERVICE_SRC.search(new RegExp(`export\\s+async\\s+function\\s+${name}`))
    assert.ok(fnIdx > 0, `${name} должен существовать`)
    const fnEnd = SERVICE_SRC.indexOf('export async function', fnIdx + 30)
    const fnSrc = SERVICE_SRC.slice(fnIdx, fnEnd > 0 ? fnEnd : undefined)
    const findSettingsIdx = fnSrc.search(/findSettingsByChatId\s*\(/)
    const dealsCallIdx = fnSrc.search(/dealsService\./)
    assert.ok(findSettingsIdx > 0, `${name} должен вызывать findSettingsByChatId(chatId)`)
    assert.ok(dealsCallIdx > 0, `${name} должен делегировать в dealsService`)
    assert.ok(
      findSettingsIdx < dealsCallIdx,
      `${name}: findSettingsByChatId должен предшествовать dealsService call; settings@${findSettingsIdx} deals@${dealsCallIdx}`,
    )
    // dealsService call должен использовать settings.userId, не chatId или input.userId
    assert.ok(
      /settings\.userId/.test(fnSrc),
      `${name} должен передавать settings.userId в dealsService (не chatId, не input.userId)`,
    )
  }
})

test('telegram.controller.ts BOT_RENT_ACTIONS: closed enum (5 actions), controller валидирует через includes', () => {
  // Whitelist actions исключает arbitrary action strings которые мог бы prislat bot
  // (compromised bot не сможет execute arbitrary deal mutations).
  const enumMatch = CTRL_SRC.match(/const\s+BOT_RENT_ACTIONS\s*:\s*BotRentAction\[\]\s*=\s*\[([^\]]+)\]/)
  assert.ok(enumMatch, 'BOT_RENT_ACTIONS enum должен быть defined')
  const items = enumMatch![1].split(',').map((s) => s.trim().replace(/['"]/g, ''))
  const expected = ['showing_liked', 'ready_deposit', 'to_contract', 'move_in', 'reject']
  for (const action of expected) {
    assert.ok(items.includes(action), `BOT_RENT_ACTIONS должен содержать "${action}"`)
  }
  // controller проверяет через includes
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+botRentAction[\s\S]*?\n\}/)![0]
  assert.ok(
    /BOT_RENT_ACTIONS\.includes\(/.test(fn),
    'botRentAction controller должен валидировать action через BOT_RENT_ACTIONS.includes(...) (closed whitelist)',
  )
})

// ── G. Logging hygiene + secret handling ─────────────────────────────────────

test('telegram.service.ts: 0 console.* calls (использует logger — Section 13 architecture rule)', () => {
  const consoleCalls = SERVICE_SRC.match(/console\.(log|error|warn|info|debug)\s*\(/g) ?? []
  assert.equal(
    consoleCalls.length,
    0,
    `telegram.service.ts не должен содержать console.* (используй logger). Найдено: ${consoleCalls.join(', ')}`,
  )
})

test('telegram.controller.ts: ≤2 console.* calls (documented F1: status L34 + createToken L49)', () => {
  // F1: documented findings в этом блоке — controller-level legacy debug logs
  // в `status` и `createToken` handlers. Future hardening: TELEGRAM-LOGGER-MIGRATE-1.
  // Тест допускает текущее count чтобы не блокировать runtime; ужесточится после
  // F1 закрытия.
  const consoleCalls = CTRL_SRC.match(/console\.(log|error|warn|info|debug)\s*\(/g) ?? []
  assert.ok(
    consoleCalls.length <= 2,
    `telegram.controller.ts должен иметь ≤2 console.* calls (documented F1); найдено ${consoleCalls.length}: ${consoleCalls.join(', ')}`,
  )
  if (consoleCalls.length > 0) {
    // Verify это именно те 2 documented logs — не новые
    const documented = /console\.error\(\s*['"]Failed to (fetch Telegram status|create Telegram link token)['"]/g
    const documentedMatches = CTRL_SRC.match(documented) ?? []
    assert.equal(
      documentedMatches.length,
      consoleCalls.length,
      `все console.* должны быть documented F1 patterns (Failed to fetch Telegram status / create Telegram link token); найдено ${consoleCalls.length} total vs ${documentedMatches.length} documented`,
    )
  }
})

test('telegram layer не имеет template literals с TELEGRAM_BOT_TOKEN / TELEGRAM_BOT_SECRET interpolation', () => {
  for (const [label, src] of [
    ['telegram.controller.ts', CTRL_SRC],
    ['telegram.service.ts', SERVICE_SRC],
  ] as const) {
    const dangerous = /`[^`]*\$\{[^}]*(TELEGRAM_BOT_TOKEN|TELEGRAM_BOT_SECRET)[^}]*\}[^`]*`/g
    const hits = [...src.matchAll(dangerous)]
    assert.equal(
      hits.length,
      0,
      `${label}: template literals с TELEGRAM secret interpolation: ${hits.map((m) => m[0]).join(' | ')}`,
    )
  }
})

test('telegram layer не делает console.* of process.env.TELEGRAM_* (secret env logging)', () => {
  for (const [label, src] of [
    ['telegram.controller.ts', CTRL_SRC],
    ['telegram.service.ts', SERVICE_SRC],
  ] as const) {
    const dangerous = /console\.\w+\s*\([^)]*process\.env\.TELEGRAM_(BOT_TOKEN|BOT_SECRET|BOT_USERNAME)[^)]*\)/g
    const hits = [...src.matchAll(dangerous)]
    assert.equal(
      hits.length,
      0,
      `${label}: console.* with process.env.TELEGRAM_*: ${hits.map((m) => m[0]).join(' | ')}`,
    )
  }
})
