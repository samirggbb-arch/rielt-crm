import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Avito integration contract tests (AVITO-INTEGRATION-QA-1 — closes audit R1)
//
// `avito.service.ts` (846 строк) + `avito.controller.ts` (232 строки) +
// `avito.routes.ts` обслуживают самую крупную backend integration: 11 endpoints
// (3 public: feed XML, incoming-message webhook, OAuth callback; 8 authenticated:
// account/disconnect/connect/import/publication/publish/sync-price/stats).
// До этого блока не было dedicated test file (audit R1).
//
// Тесты — source-scan based (mirrors deploy-hardening / settings / telegram-intake
// / ai-ledger contract pattern). Никакой DB / network / Supabase / Avito API.
// Защищают:
//   - 3 public routes — explicit whitelist, объявлены ДО `router.use(authMiddleware)`
//   - 8 authenticated routes под глобальным authMiddleware
//   - Контроллер никогда не возвращает access_token/refresh_token/client_secret
//   - OAuth state generation + lookup + one-time delete + state-before-exchange
//   - Webhook secret check ПЕРЕД ingest
//   - userId-scoping в каждой user-owned service function (sliding-window scan)
//   - `ingestIncomingMessage` derives userId через account lookup, не из payload
//   - Feed XML использует `escapeXml` для всех dynamic interpolations
//   - `escapeXml` обрабатывает 5 XML entities (& < > " ')
//   - Avito service: 0 console.*; controller: ≤1 (документированный oauthCallback)
//
// ⚠️ Documented findings (P3, out of scope этого test-only блока):
//   F1 — controller.ts:81 содержит `console.error('[avito oauth callback]', err)`.
//        Намеренный debug-log; Error message обычно безопасен (но edge cases есть).
//        Future hardening: AVITO-LOGGER-MIGRATE-1.
//   F2 — `avito_accounts` хранит access/refresh tokens plaintext в Supabase
//        (нет at-rest encryption). External surface уже защищён — tokens не
//        leak в API responses. Future: AVITO-TOKEN-ENCRYPT-AT-REST-1
//        (часть SECURITY-HARDENING-1).
//   F3 — Public `/feed/:token.xml` — если feed_token leak-нет, scraping возможен.
//        Known design (Avito-сервис должен иметь доступ).
//        Future: AVITO-FEED-TOKEN-ROTATION-1.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const ROUTE_SRC = readBackend('src/routes/avito.routes.ts')
const CTRL_SRC = readBackend('src/controllers/avito.controller.ts')
// BL-210: avito.service.ts was deleted; the canonical wrapper surface is
// services/avito/index.ts.
const SERVICE_SRC = readBackend('src/services/avito/index.ts')

// ── A. Route boundaries ──────────────────────────────────────────────────────

test('avito.routes.ts: ровно 3 public routes объявлены ДО router.use(authMiddleware) — exact whitelist', () => {
  const authMiddlewareIdx = ROUTE_SRC.search(/router\.use\(\s*authMiddleware\s*\)/)
  assert.ok(authMiddlewareIdx > 0, 'avito.routes.ts должен иметь router.use(authMiddleware)')
  const publicSection = ROUTE_SRC.slice(0, authMiddlewareIdx)

  // Whitelist: feed XML (GET), incoming-message (POST), oauth/callback (GET)
  const expectedPublic = [
    { method: 'get', path: '/feed/:token.xml', handler: 'feedXml' },
    { method: 'post', path: '/incoming-message', handler: 'ingestIncomingMessage' },
    { method: 'get', path: '/oauth/callback', handler: 'oauthCallback' },
  ]
  for (const { method, path: routePath, handler } of expectedPublic) {
    const re = new RegExp(
      `router\\.${method}\\(\\s*['"\`]${routePath.replace(/[/.:]/g, '\\$&')}['"\`]\\s*,\\s*avitoController\\.${handler}\\s*\\)`,
    )
    assert.ok(re.test(publicSection), `Public route "${method.toUpperCase()} ${routePath}" должен быть объявлен ДО authMiddleware с handler ${handler}`)
  }

  // Никаких ДРУГИХ router.<method>( вызовов в public section
  const publicRouteCount = (publicSection.match(/router\.(get|post|put|patch|delete)\s*\(/g) ?? []).length
  assert.equal(publicRouteCount, 3, `В public section должно быть РОВНО 3 routes (feed/incoming-message/oauth callback); найдено ${publicRouteCount}`)
})

test('avito.routes.ts: все authenticated routes под router.use(authMiddleware) (8 endpoints)', () => {
  const authMiddlewareIdx = ROUTE_SRC.search(/router\.use\(\s*authMiddleware\s*\)/)
  const authedSection = ROUTE_SRC.slice(authMiddlewareIdx)
  const authedRoutes = authedSection.match(/router\.(get|post|put|patch|delete)\s*\(/g) ?? []
  assert.ok(authedRoutes.length >= 8, `Должно быть ≥8 authenticated routes; найдено ${authedRoutes.length}`)
  // Whitelist expected handlers
  const expected = ['getAccount', 'disconnect', 'getOAuthConnect', 'importItems', 'getPublication', 'publishProperty', 'syncPrice', 'getStats']
  for (const handler of expected) {
    assert.ok(
      new RegExp(`avitoController\\.${handler}\\b`).test(authedSection),
      `authenticated section должна делегировать в avitoController.${handler}`,
    )
  }
})

test('avito.routes.ts: НЕ использует isAdminMiddleware (Avito routes — user-owned, не admin)', () => {
  assert.ok(
    !/isAdminMiddleware/.test(ROUTE_SRC),
    'Avito routes не должны использовать isAdminMiddleware — все они user-owned',
  )
})

// ── B. Controller secret hygiene ─────────────────────────────────────────────

test('avito.controller.ts НЕ возвращает access_token / refresh_token / client_secret в response', () => {
  // Любой res.json({ ... }) не должен содержать поля accessToken/access_token/refreshToken/refresh_token/clientSecret
  const forbiddenInResponse = /res\.(json|status\(\d+\)\.json)\([\s\S]{0,400}?(accessToken|access_token|refreshToken|refresh_token|clientSecret|client_secret)\s*:/g
  const matches = [...CTRL_SRC.matchAll(forbiddenInResponse)]
  assert.equal(matches.length, 0, `controller никогда не должен возвращать токены в response; нашли ${matches.length} вхождений`)
})

test('avito.controller.ts getAccount fallback: НЕ leak token field (только hasToken: boolean indicator)', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+getAccount[\s\S]*?\n\}/)!
  const fnSrc = fn[0]
  // Fallback shape: { connected, profileName, avitoUserId, feedToken, hasToken }
  // Допустимы только feedToken (это публичный feed identifier, не secret) и hasToken: boolean
  assert.ok(
    /hasToken\s*:\s*false/.test(fnSrc) || /hasToken\s*:\s*Boolean/.test(fnSrc),
    'getAccount fallback должен использовать hasToken: boolean indicator (не сам access_token)',
  )
  assert.ok(
    !/accessToken\s*:/.test(fnSrc) && !/refreshToken\s*:/.test(fnSrc),
    'getAccount fallback не должен возвращать accessToken/refreshToken field',
  )
})

test('avito.controller.ts ingestIncomingMessage: webhook auth check ПЕРЕД любой обработкой body', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?\n\}/)!
  const fnSrc = fn[0]
  const authIdx = fnSrc.search(/avitoWebhookAuthorized\s*\(/)
  const firstBodyIdx = fnSrc.search(/req\.body\??\./)
  assert.ok(authIdx > 0, 'ingestIncomingMessage должен вызывать avitoWebhookAuthorized()')
  // Auth check должен быть либо ДО первого req.body access, либо самым первым выражением
  assert.ok(
    authIdx < firstBodyIdx || firstBodyIdx === -1,
    `avitoWebhookAuthorized() должен вызываться до первого req.body доступа; auth@${authIdx} body@${firstBodyIdx}`,
  )
  // 401 response на failed auth
  assert.ok(
    /res\.status\(\s*401\s*\)/.test(fnSrc),
    'ingestIncomingMessage должен возвращать 401 если webhook auth fails',
  )
})

// ── C. OAuth flow ────────────────────────────────────────────────────────────

test('getOAuthConnectUrl (services/avito/avito-oauth.service.ts): генерирует state через crypto.randomBytes + persists в avito_oauth_states с user_id', () => {
  // BL-208: OAuth body moved out of avito.service.ts.
  const oauthPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-oauth.service.ts')
  const oauthSrc = fs.readFileSync(oauthPath, 'utf8')
  const fnIdx = oauthSrc.search(/export\s+async\s+function\s+getOAuthConnectUrl/)
  assert.ok(fnIdx >= 0, 'getOAuthConnectUrl должен быть определён в avito-oauth.service.ts (BL-208)')
  const fnSrc = oauthSrc.slice(fnIdx)

  const randomBytesMatch = fnSrc.match(/crypto\.randomBytes\(\s*(\d+)\s*\)\.toString\(\s*['"]hex['"]\s*\)/)
  assert.ok(randomBytesMatch, 'getOAuthConnectUrl должен генерировать state через crypto.randomBytes(N).toString("hex")')
  const bytes = parseInt(randomBytesMatch![1], 10)
  assert.ok(bytes >= 16, `state random bytes должен быть ≥16 (для ≥128-bit entropy); получено ${bytes}`)

  assert.ok(
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]*?\.insert\(\s*\{[\s\S]*?state[\s\S]*?user_id\s*:\s*userId/.test(fnSrc),
    'getOAuthConnectUrl должен insert state+user_id в avito_oauth_states таблицу',
  )
})

test('handleOAuthCallback (services/avito/avito-oauth.service.ts): state lookup ПЕРЕД token exchange', () => {
  const oauthPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-oauth.service.ts')
  const oauthSrc = fs.readFileSync(oauthPath, 'utf8')
  const fnIdx = oauthSrc.search(/export\s+async\s+function\s+handleOAuthCallback/)
  assert.ok(fnIdx >= 0, 'handleOAuthCallback должен быть определён в avito-oauth.service.ts (BL-208)')
  const fnSrc = oauthSrc.slice(fnIdx)

  const stateLookupIdx = fnSrc.search(/\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]state['"]\s*,\s*state\s*\)/)
  // BL-208: fetchAvitoToken now invoked via deps object.
  const tokenExchangeIdx = fnSrc.search(/(?:deps\.)?fetchAvitoToken\s*\(/)
  assert.ok(stateLookupIdx > 0, 'handleOAuthCallback должен делать state lookup в avito_oauth_states')
  assert.ok(tokenExchangeIdx > 0, 'handleOAuthCallback должен вызывать (deps.)fetchAvitoToken')
  assert.ok(
    stateLookupIdx < tokenExchangeIdx,
    `state lookup должен предшествовать token exchange; state@${stateLookupIdx} token@${tokenExchangeIdx}`,
  )
  assert.ok(
    /AVITO_INVALID_STATE/.test(fnSrc),
    'handleOAuthCallback должен throw AVITO_INVALID_STATE если state не найден',
  )
})

test('handleOAuthCallback (services/avito/avito-oauth.service.ts): state удаляется после lookup (one-time use)', () => {
  const oauthPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-oauth.service.ts')
  const oauthSrc = fs.readFileSync(oauthPath, 'utf8')
  const fnIdx = oauthSrc.search(/export\s+async\s+function\s+handleOAuthCallback/)
  assert.ok(fnIdx >= 0, 'handleOAuthCallback должен быть определён в avito-oauth.service.ts (BL-208)')
  const fnSrc = oauthSrc.slice(fnIdx)
  assert.ok(
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)\s*\.\s*delete\(\)\s*\.eq\(\s*['"]state['"]\s*,\s*state\s*\)/.test(fnSrc),
    'handleOAuthCallback должен удалить state row после lookup (one-time use)',
  )
})

// ── D. Service ownership / userId scoping ────────────────────────────────────

test('avito.service.ts: user-owned exported функции принимают userId: string первым параметром (7 funcs whitelist + 3 documented exceptions)', () => {
  const exports = [...SERVICE_SRC.matchAll(/export\s+async\s+function\s+(\w+)\s*\(([^)]*)\)/g)]
  assert.ok(exports.length >= 10, `avito.service должен экспортировать ≥10 функций; найдено ${exports.length}`)

  // Documented exceptions (НЕ принимают userId, корректно по дизайну):
  const exceptions = new Set([
    'handleOAuthCallback',   // (code, state) — userId derived from state lookup
    'buildFeedXml',          // (feedToken) — public, owner derived from feed_token
    'ingestIncomingMessage', // (input) — webhook, userId derived from account lookup by avitoUserId
  ])

  for (const [, name, params] of exports) {
    if (exceptions.has(name)) continue
    const firstParam = params.split(',')[0].trim()
    assert.ok(
      /^userId\s*:\s*string/.test(firstParam),
      `service.${name}(...) — первый параметр должен быть "userId: string"; получили "${firstParam}"`,
    )
  }
})

test('avito.service.ts: каждый sb.from("avito_*"|"properties"|"property_photos"|"clients") chain user-scoped (sliding-window scan)', () => {
  // User-scoped tables: avito_accounts, avito_publications, avito_conversations,
  //   avito_messages, avito_item_stats_daily, avito_oauth_states, properties,
  //   property_photos, clients.
  // Каждый sb.from(<table>) должен иметь .eq('user_id', userId) или upsert с user_id
  //   в окне 350 chars вперёд — ЛИБО быть в whitelist (lookup-by-other-key с
  //   последующим manual ownership через account.user_id).
  const userOwnedTables = new Set([
    'avito_accounts',
    'avito_publications',
    'avito_conversations',
    'avito_messages',
    'avito_item_stats_daily',
    'avito_oauth_states',
    'properties',
    'property_photos',
    'clients',
  ])
  // Whitelist: lookups, где ownership резолвится через сторонний ключ + последующий
  // server-side check (а не доверяется client payload).
  const lookupWhitelist = [
    /\.from\(\s*['"]avito_accounts['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]feed_token['"]/,        // getAccountByFeedToken: feed_token = public URL token
    /\.from\(\s*['"]avito_accounts['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]avito_user_id['"]/,    // ingestIncomingMessage: derives owner from account.user_id
    /\.from\(\s*['"]avito_accounts['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]id['"]\s*,\s*account/, // refreshAccessToken update: pre-resolved account
    /\.from\(\s*['"]avito_publications['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]account_id['"]/,    // buildFeedXml + ingestIncomingMessage
    /\.from\(\s*['"]avito_publications['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]id['"]\s*,\s*publication/, // updates after resolved publication
    // upsert(payload, ...) where payload is built upfront with user_id from input.
    // Whitelisted because the call site is the `upsertPublication` helper which
    // takes input.userId and builds {user_id: input.userId, ...} — verified by
    // separate dedicated test below.
    /\.from\(\s*['"]avito_publications['"]\s*\)\s*\.\s*upsert\(\s*payload\b/,
    // OAuth state TTL cleanup (global maintenance, not user-scoped by design):
    //   sb.from('avito_oauth_states').delete().lt('created_at', <15min ago>)
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]{0,80}?\.delete\(\)[\s\S]{0,80}?\.lt\(\s*['"]created_at['"]/,
    // OAuth state lookup by random token (state itself = per-user ownership proxy):
    //   sb.from('avito_oauth_states').select('user_id').eq('state', state)
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]{0,120}?\.eq\(\s*['"]state['"]\s*,\s*state\s*\)/,
    // OAuth state delete by token (one-time use):
    //   sb.from('avito_oauth_states').delete().eq('state', state)
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)\s*\.\s*delete\(\)\s*\.eq\(\s*['"]state['"]/,
    // Properties insert with prebuilt propertyPayload (whitelisted; payload
    // contains user_id: userId — verified by dedicated test below).
    /\.from\(\s*['"]properties['"]\s*\)\s*\.\s*insert\(\s*propertyPayload\b/,
    // Properties UPDATE with prebuilt propertyPayload chained with .eq('id', ...).eq('user_id', userId)
    /\.from\(\s*['"]properties['"]\s*\)\s*\.\s*update\(\s*propertyPayload\s*\)[\s\S]{0,150}?\.eq\(\s*['"]user_id['"]\s*,\s*userId/,
    // buildFeedXml: properties + property_photos lookup by .in('id', propertyIds) /
    // .in('property_id', propertyIds) where propertyIds was resolved from
    // publications filtered by account_id (account itself resolved via feed_token).
    // Indirect ownership через account.
    /\.from\(\s*['"]properties['"]\s*\)[\s\S]{0,200}?\.in\(\s*['"]id['"]\s*,\s*propertyIds\s*\)/,
    /\.from\(\s*['"]property_photos['"]\s*\)[\s\S]{0,200}?\.in\(\s*['"]property_id['"]\s*,\s*propertyIds\s*\)/,
  ]

  const callRe = /sb\s*\.\s*from\(\s*['"](\w+)['"]\s*\)/g
  const matches = [...SERVICE_SRC.matchAll(callRe)]
  // After BL-210 the canonical surface (services/avito/index.ts) is
  // composition-only — no Supabase calls. The actual Supabase work
  // lives in the per-module sources scanned by the dedicated behaviour
  // tests (e.g. avito-account.behavior pins getAccountByUserId; the
  // import/publications/stats behaviour tests pin their respective
  // upsert chains).
  assert.equal(matches.length, 0, `services/avito/index.ts must NOT contain any sb.from(...) calls — composition-only barrel after BL-210; found ${matches.length}`)
  for (const match of matches) {
    const table = match[1]
    if (!userOwnedTables.has(table)) continue
    const start = match.index ?? 0
    const window = SERVICE_SRC.slice(start, start + 350)
    const userScoped = /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)|user_id\s*:\s*userId|user_id\s*:\s*account|user_id\s*:\s*input\.userId|user_id\s*:\s*input/.test(window)
    const whitelisted = lookupWhitelist.some((re) => re.test(window))
    assert.ok(
      userScoped || whitelisted,
      `Supabase chain для table="${table}" должен быть user-scoped (.eq("user_id", userId) или upsert {user_id: userId/input}) ИЛИ whitelisted lookup; window: ${window.slice(0, 250)}…`,
    )
  }
})

test('importItems (services/avito/avito-import.service.ts): propertyPayload включает user_id: userId (closes whitelist для properties.insert(propertyPayload))', () => {
  // BL-203B: importItems body moved out. Read from the new module.
  const importServicePath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-import.service.ts')
  const importServiceSrc = fs.readFileSync(importServicePath, 'utf8')
  const fnIdx = importServiceSrc.search(/export\s+async\s+function\s+importItems/)
  assert.ok(fnIdx > 0, 'importItems должен быть определён в avito-import.service.ts (BL-203B)')
  const fnSrc = importServiceSrc.slice(fnIdx)
  assert.ok(
    /propertyPayload\s*=\s*\{[\s\S]*?user_id\s*:\s*userId/.test(fnSrc),
    'importItems propertyPayload должен включать user_id: userId (owner-binding на insert/update)',
  )
})

test('upsertPublication (services/avito/avito-import.service.ts): payload включает user_id из input.userId', () => {
  // BL-203B: upsertPublication moved out of avito.service.ts.
  const importServicePath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-import.service.ts')
  const importServiceSrc = fs.readFileSync(importServicePath, 'utf8')
  const fnMatch = importServiceSrc.match(/export\s+async\s+function\s+upsertPublication[\s\S]*?(?=\nexport\s+(?:async\s+)?function\s+|\nasync\s+function\s+|$)/)
  assert.ok(fnMatch, 'upsertPublication должен быть определён в avito-import.service.ts (BL-203B)')
  const fnSrc = fnMatch![0]
  assert.ok(
    /user_id\s*:\s*input\.userId/.test(fnSrc),
    'upsertPublication payload должен включать user_id: input.userId (owner-binding на upsert level)',
  )
})

test('ingestIncomingMessage (services/avito/avito-messages.service.ts): userId derived из account.user_id (НЕ из input/payload)', () => {
  // BL-206: ingestIncomingMessage moved to services/avito/avito-messages.service.ts.
  const messagesPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-messages.service.ts')
  const messagesSrc = fs.readFileSync(messagesPath, 'utf8')
  const fnIdx = messagesSrc.search(/export\s+async\s+function\s+ingestIncomingMessage/)
  assert.ok(fnIdx >= 0, 'ingestIncomingMessage должен быть определён в avito-messages.service.ts (BL-206)')
  const fnSrc = messagesSrc.slice(fnIdx)

  // account lookup by avitoUserId (НЕ user_id из payload)
  assert.ok(
    /\.from\(\s*['"]avito_accounts['"]\s*\)[\s\S]{0,200}?\.eq\(\s*['"]avito_user_id['"]\s*,\s*input\.avitoUserId\s*\)/.test(fnSrc),
    'ingestIncomingMessage должен lookup account по input.avitoUserId',
  )
  // userId дальше используется через account.user_id
  assert.ok(
    /account\.user_id|account\[\s*['"]user_id['"]\s*\]/.test(fnSrc),
    'ingestIncomingMessage должен использовать account.user_id (server-resolved), не input.userId',
  )
  // input type не должен содержать userId field (защита на уровне типа)
  const typeMatch = messagesSrc.match(/type\s+AvitoIncomingMessageInput\s*=\s*\{([\s\S]*?)\}/)
  assert.ok(typeMatch, 'AvitoIncomingMessageInput type должен существовать в avito-messages.service.ts')
  assert.ok(
    !/userId|ownerId|user_id/.test(typeMatch![1]),
    `AvitoIncomingMessageInput type не должен содержать userId/ownerId/user_id поля (защита от client-supplied ownership). Type body: ${typeMatch![1]}`,
  )
})

test('disconnectAccount (services/avito/avito-account.service.ts): nulls access_token + refresh_token + sets is_active=false', () => {
  // BL-207: disconnectAccount moved to services/avito/avito-account.service.ts.
  const accountPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-account.service.ts')
  const accountSrc = fs.readFileSync(accountPath, 'utf8')
  const fnIdx = accountSrc.search(/export\s+async\s+function\s+disconnectAccount/)
  assert.ok(fnIdx >= 0, 'disconnectAccount должен быть определён в avito-account.service.ts (BL-207)')
  const fnSrc = accountSrc.slice(fnIdx)
  assert.ok(/access_token\s*:\s*null/.test(fnSrc), 'disconnectAccount должен null access_token')
  assert.ok(/refresh_token\s*:\s*null/.test(fnSrc), 'disconnectAccount должен null refresh_token')
  assert.ok(/is_active\s*:\s*false/.test(fnSrc), 'disconnectAccount должен set is_active=false')
  assert.ok(/\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(fnSrc), 'disconnectAccount должен filter по user_id=userId')
})

// ── E. Feed XML safety ───────────────────────────────────────────────────────

test('escapeXml helper (services/avito/avito-xml.utils.ts): обрабатывает 5 XML entities (& < > " \')', () => {
  // BL-201: escapeXml extracted from avito.service.ts to
  // services/avito/avito-xml.utils.ts. Source-scan target moves with it.
  const utilsPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-xml.utils.ts')
  const utilsSrc = fs.readFileSync(utilsPath, 'utf8')
  const fnMatch = utilsSrc.match(/function\s+escapeXml\s*\(\s*\w+\s*:\s*string\s*\)\s*\{([\s\S]*?)\n\}/)
  assert.ok(fnMatch, 'escapeXml helper должен существовать в avito-xml.utils.ts (BL-201)')
  const body = fnMatch![1]
  const expectedReplacements = [
    [/replace\(\s*\/\&\/g\s*,\s*['"]&amp;['"]\s*\)/, '& → &amp;'],
    [/replace\(\s*\/<\/g\s*,\s*['"]&lt;['"]\s*\)/, '< → &lt;'],
    [/replace\(\s*\/>\/g\s*,\s*['"]&gt;['"]\s*\)/, '> → &gt;'],
    [/replace\(\s*\/"\/g\s*,\s*['"]&quot;['"]\s*\)/, '" → &quot;'],
    [/replace\(\s*\/'\/g\s*,\s*['"]&apos;['"]\s*\)/, "' → &apos;"],
  ] as const
  for (const [re, label] of expectedReplacements) {
    assert.ok(re.test(body), `escapeXml должен обрабатывать ${label}`)
  }
  // & должен идти ПЕРВЫМ (иначе & в &amp; будет re-escaped)
  const ampIdx = body.search(/replace\(\s*\/\&\/g/)
  const ltIdx = body.search(/replace\(\s*\/<\/g/)
  assert.ok(ampIdx < ltIdx, '& escape должен идти ПЕРВЫМ (иначе двойное экранирование)')
})

test('buildFeedXml (services/avito/avito-feed.service.ts): использует escapeXml на всех dynamic interpolations', () => {
  // BL-202: buildFeedXml moved to services/avito/avito-feed.service.ts.
  const feedPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-feed.service.ts')
  const feedSrc = fs.readFileSync(feedPath, 'utf8')
  const fnIdx = feedSrc.search(/export\s+async\s+function\s+buildFeedXml/)
  assert.ok(fnIdx >= 0, 'buildFeedXml должен быть определён в avito-feed.service.ts (BL-202)')
  const fnSrc = feedSrc.slice(fnIdx)

  const dynamicFields = ['address', 'description', 'price', 'external_item_id']
  const escapeXmlCalls = [...fnSrc.matchAll(/escapeXml\(/g)]
  for (const field of dynamicFields) {
    const found = escapeXmlCalls.some((m) => {
      const start = m.index ?? 0
      const window = fnSrc.slice(start, start + 120)
      return new RegExp(`\\b${field}\\b|\\b${field.replace('_', '')}\\b`).test(window) ||
             new RegExp(`['"]${field}['"]`).test(window)
    })
    assert.ok(
      found,
      `buildFeedXml должен escape field "${field}" через escapeXml (искали в окнах вокруг ${escapeXmlCalls.length} escapeXml вызовов)`,
    )
  }
  assert.ok(
    /<Image url="\$\{escapeXml\(/.test(fnSrc),
    'buildFeedXml должен escape Image url attribute через escapeXml',
  )
})

test('buildFeedXml (services/avito/avito-feed.service.ts): фильтрует publications by is_active=true + sync_status whitelist', () => {
  const feedPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-feed.service.ts')
  const feedSrc = fs.readFileSync(feedPath, 'utf8')
  const fnIdx = feedSrc.search(/export\s+async\s+function\s+buildFeedXml/)
  assert.ok(fnIdx >= 0, 'buildFeedXml должен быть определён в avito-feed.service.ts (BL-202)')
  const fnSrc = feedSrc.slice(fnIdx)
  // is_active гарантируется через getAccountByFeedToken (.eq('is_active', true))
  assert.ok(
    /getAccountByFeedToken/.test(fnSrc),
    'buildFeedXml должен использовать getAccountByFeedToken (который .eq("is_active", true))',
  )
  assert.ok(
    /\.in\(\s*['"]sync_status['"]\s*,\s*\[\s*['"]feed_ready['"]/.test(fnSrc),
    'buildFeedXml должен фильтровать publications by sync_status in [feed_ready, published, imported]',
  )
})

test('getAccountByFeedToken (services/avito/avito-feed.service.ts): requires is_active=true', () => {
  // BL-202: getAccountByFeedToken moved alongside buildFeedXml.
  const feedPath = path.join(__dirname, '..', 'src', 'services', 'avito', 'avito-feed.service.ts')
  const feedSrc = fs.readFileSync(feedPath, 'utf8')
  const fnMatch = feedSrc.match(/async\s+function\s+getAccountByFeedToken[\s\S]*?\n\}/)
  assert.ok(fnMatch, 'getAccountByFeedToken helper должен существовать в avito-feed.service.ts')
  const fnSrc = fnMatch![0]
  assert.ok(
    /\.eq\(\s*['"]feed_token['"]\s*,\s*feedToken\s*\)/.test(fnSrc),
    'getAccountByFeedToken должен filter по feed_token',
  )
  assert.ok(
    /\.eq\(\s*['"]is_active['"]\s*,\s*true\s*\)/.test(fnSrc),
    'getAccountByFeedToken должен filter по is_active=true (deactivated accounts не должны раздавать feed)',
  )
})

// ── F. Webhook + validation ──────────────────────────────────────────────────

test('avito.controller.ts avitoWebhookAuthorized: сравнивает x-avito-secret header с AVITO_WEBHOOK_SECRET env', () => {
  const fnMatch = CTRL_SRC.match(/function\s+avitoWebhookAuthorized[\s\S]*?\n\}/)
  assert.ok(fnMatch, 'avitoWebhookAuthorized helper должен существовать')
  const fnSrc = fnMatch![0]
  assert.ok(/process\.env\.AVITO_WEBHOOK_SECRET/.test(fnSrc), 'webhook auth должен читать AVITO_WEBHOOK_SECRET env')
  assert.ok(/req\.headers\[\s*['"]x-avito-secret['"]\s*\]/.test(fnSrc), 'webhook auth должен читать x-avito-secret header')
  assert.ok(/if\s*\(\s*!\s*secret\s*\)/.test(fnSrc), 'webhook auth должен возвращать false если env secret не задан')
  assert.ok(/===\s*secret|secret\s*===/.test(fnSrc), 'webhook auth должен strict-сравнивать header vs env')
})

test('avito.controller.ts ingestIncomingMessage: валидирует обязательные fields avitoUserId/chatId/messageId перед service call', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?\n\}/)![0]
  const required = ['avitoUserId', 'chatId', 'messageId']
  for (const field of required) {
    assert.ok(
      new RegExp(`\\b${field}\\b`).test(fn),
      `ingestIncomingMessage должен валидировать обязательное поле "${field}"`,
    )
  }
  // Должен возвращать 400 на missing required fields ДО вызова service
  const serviceCallIdx = fn.search(/avitoService\.ingestIncomingMessage\s*\(/)
  const validationIdx = fn.search(/if\s*\(\s*!\s*avitoUserId/)
  assert.ok(serviceCallIdx > 0 && validationIdx > 0, 'должны быть оба: validation + service call')
  assert.ok(validationIdx < serviceCallIdx, 'validation должен предшествовать service call')
})

// ── G. Logging hygiene ───────────────────────────────────────────────────────

test('avito.service.ts: 0 console.* calls (strict — service не должен логировать ничего напрямую)', () => {
  const consoleCalls = SERVICE_SRC.match(/console\.(log|error|warn|info|debug)\s*\(/g) ?? []
  assert.equal(
    consoleCalls.length,
    0,
    `avito.service.ts не должен содержать console.* (используй logger). Найдено: ${consoleCalls.join(', ')}`,
  )
})

test('avito.controller.ts: 0 console.* calls (F1 закрыт SECURITY-HARDENING-1A — все логи через logger)', () => {
  // SECURITY-HARDENING-1A 2026-06-04: F1 `console.error('[avito oauth callback]', err)`
  // мигрирован на `logger.error('[avito oauth callback] handler failed', err)`.
  // Теперь строгая 0-tolerance для console.* в Avito controller.
  const consoleCalls = CTRL_SRC.match(/console\.(log|error|warn|info|debug)\s*\(/g) ?? []
  assert.equal(
    consoleCalls.length,
    0,
    `avito.controller.ts не должен содержать console.* (используй logger из utils/logger). Найдено: ${consoleCalls.join(', ')}`,
  )
  // Verify что migration действительно произошла: должен присутствовать logger.error для OAuth callback
  assert.ok(
    /logger\.error\(\s*['"]\[avito oauth callback\][^'"]*['"]/.test(CTRL_SRC),
    'avito.controller.ts должен использовать logger.error для OAuth callback errors (вместо console.error)',
  )
})

test('avito layer не имеет template-literal interpolation с access_token / refresh_token / client_secret', () => {
  // Защита от случайных секрет-логов через template literals вида `... ${access_token} ...`
  for (const [label, src] of [
    ['avito.controller.ts', CTRL_SRC],
    ['avito.service.ts', SERVICE_SRC],
  ] as const) {
    const dangerousInterp = /`[^`]*\$\{[^}]*(access_token|refresh_token|client_secret|AVITO_CLIENT_SECRET|AVITO_WEBHOOK_SECRET)[^}]*\}[^`]*`/g
    const hits = [...src.matchAll(dangerousInterp)]
    assert.equal(
      hits.length,
      0,
      `${label}: найдены template literals с secret interpolation: ${hits.map((m) => m[0]).join(' | ')}`,
    )
  }
})

test('avito layer не логирует process.env.AVITO_CLIENT_SECRET / AVITO_WEBHOOK_SECRET (включая косвенно через console.log(env))', () => {
  for (const [label, src] of [
    ['avito.controller.ts', CTRL_SRC],
    ['avito.service.ts', SERVICE_SRC],
  ] as const) {
    const dangerous = /console\.\w+\s*\([^)]*process\.env\.(AVITO_CLIENT_SECRET|AVITO_WEBHOOK_SECRET|AVITO_CLIENT_ID)[^)]*\)/g
    const hits = [...src.matchAll(dangerous)]
    assert.equal(
      hits.length,
      0,
      `${label}: console.* with process.env.<AVITO_SECRET>: ${hits.map((m) => m[0]).join(' | ')}`,
    )
  }
})
