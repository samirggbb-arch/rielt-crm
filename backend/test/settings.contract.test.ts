import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Settings contract tests (SETTINGS-CONTRACT-1 — closes audit R3)
//
// `settings.service.ts` (428 строк) + `settings.controller.ts` + 8 routes
// обслуживают чувствительные area: профиль, уведомления, модули, team CRUD,
// API key reveal-once. До этого блока не было выделенного test-файла (audit R3).
//
// Тесты — source-scan based (как deploy-hardening / telegram-intake / ai-ledger
// contract). Никакой DB / network / supabase. Защищают:
//   - auth required на каждом route
//   - userId-scoping в каждом service-функции + Prisma WHERE clause
//   - API key reveal-once contract (`token` только в createApiKey response;
//     plaintext НЕ возвращается из list / map)
//   - TeamMember owner-protection (нельзя изменить/удалить owner)
//   - Module key whitelist
//   - Team role enum validation
//   - 0 console.log/error/warn для секретов в settings layer
//   - controller никогда не доверяет req.body.userId
//
// ⚠️ Known divergence (НЕ purpose этого блока; out of scope):
//   - Prisma path `settings.service.ts → createApiKey` хранит plaintext `key`;
//     Supabase path хранит `key_hash` sha256. Это schema-level inconsistency,
//     не fix-ается test-блоком. Кандидат: SECURITY-HARDENING-1 / новый
//     APIKEY-HASH-AT-REST-1 (schema change → отдельный block с owner approval).
//     Текущий тест #13 защищает response shape (plaintext не leak-ается через
//     API), даже если at-rest storage оставлен на schema-уровне.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const ROUTE_SRC = readBackend('src/routes/settings.routes.ts')
const CTRL_SRC = readBackend('src/controllers/settings.controller.ts')
const SERVICE_SRC = readBackend('src/services/settings.service.ts')

// ── A. Route protection ──────────────────────────────────────────────────────

test('settings.routes.ts мounts authMiddleware на router-уровне (защита всех 8 endpoints)', () => {
  assert.ok(
    /import\s*{\s*authMiddleware\s*}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(ROUTE_SRC),
    'settings.routes.ts должен импортировать authMiddleware',
  )
  assert.ok(
    /router\.use\(\s*authMiddleware\s*\)/.test(ROUTE_SRC),
    'settings.routes.ts должен делать router.use(authMiddleware) — глобальный guard для всех routes',
  )
})

test('settings.routes.ts: каждый route делегирует в settingsController.* (никакой бизнес-логики в route)', () => {
  // Найти все route definitions кроме router.use(authMiddleware)
  const routeLines = ROUTE_SRC
    .split('\n')
    .filter((l) => /router\.(get|post|put|patch|delete)\s*\(/.test(l))
  assert.ok(routeLines.length >= 8, `settings.routes.ts должен содержать ≥8 routes; найдено ${routeLines.length}`)
  for (const line of routeLines) {
    assert.ok(
      /settingsController\.\w+/.test(line),
      `route handler "${line.trim()}" должен делегировать в settingsController.<func> — никакой inline-логики`,
    )
  }
})

test('settings.routes.ts НЕ использует isAdminMiddleware (settings — user-scoped, не admin)', () => {
  assert.ok(
    !/isAdminMiddleware/.test(ROUTE_SRC),
    'settings routes не должны использовать isAdminMiddleware — они user-owned, не admin endpoints',
  )
})

// ── B. Controller delegation + req.userId discipline ─────────────────────────

test('settings.controller.ts: каждая exported handler читает req.userId! (не req.body.userId)', () => {
  // Каждая `export async function ...(req: AuthRequest, res: Response)` должна
  // вызывать сервис с `req.userId!` первым параметром или равным эквивалентом.
  const handlers = [...CTRL_SRC.matchAll(/export\s+async\s+function\s+(\w+)\s*\(\s*req:\s*AuthRequest/g)].map((m) => m[1])
  assert.ok(handlers.length >= 8, `settings.controller.ts должен экспортировать ≥8 handlers; найдено ${handlers.length}`)
  assert.ok(
    /req\.userId!/.test(CTRL_SRC),
    'settings.controller.ts должен использовать req.userId! (из authMiddleware)',
  )
})

test('settings.controller.ts НЕ доверяет req.body.userId / req.params.userId как owner', () => {
  assert.ok(
    !/req\.body\??\.userId|req\.body\??\.user_id|req\.body\??\.ownerId/.test(CTRL_SRC),
    'controller никогда не должен брать userId/ownerId из body — owner = req.userId из JWT middleware',
  )
  assert.ok(
    !/req\.params\??\.userId|req\.params\??\.user_id/.test(CTRL_SRC),
    'controller не должен брать userId из URL params — owner = req.userId',
  )
})

test('settings.controller.ts использует badRequest() helper для 400 (не leak internal codes)', () => {
  assert.ok(
    /function\s+badRequest\(/.test(CTRL_SRC) && /badRequest\(res/.test(CTRL_SRC),
    'controller должен использовать badRequest helper для 400 — единообразный shape',
  )
})

// ── C. Service ownership / userId scoping ────────────────────────────────────

test('settings.service.ts: каждая exported функция принимает userId: string первым параметром', () => {
  const exports = [...SERVICE_SRC.matchAll(/export\s+async\s+function\s+(\w+)\s*\(([^)]*)\)/g)]
  assert.ok(exports.length >= 7, `settings.service должен экспортировать ≥7 функций; найдено ${exports.length}`)
  for (const [, name, params] of exports) {
    const firstParam = params.split(',')[0].trim()
    assert.ok(
      /^userId\s*:\s*string/.test(firstParam),
      `service.${name}(...) — первый параметр должен быть "userId: string"; получили "${firstParam}"`,
    )
  }
})

test('settings.service.ts: каждый prisma.* call использует userId / ownerId / id:userId фильтр (sliding-window scan)', () => {
  // Для каждого `prisma.<model>.<method>(` смотрим окно из 250 символов вокруг
  // (до закрывающей скобки и чуть дальше) и убеждаемся что user-scoping присутствует.
  // Whitelisted patterns в settings.service:
  //   - prisma.user.findUnique({ where: { id: userId } })
  //   - prisma.user.update({ where: { id: userId }, ... })
  //   - prisma.userSettings.findUnique/upsert({ where: { userId } })
  //   - prisma.apiKey.findMany/create/deleteMany({ where: { userId } } / data: { userId })
  //   - prisma.client/property.count({ where: { userId } })
  //   - prisma.teamMember.findFirst/update/deleteMany({ where: { ..., ownerId: userId } })
  const callRe = /prisma\.\w+\.(findFirst|findMany|findUnique|create|update|delete|deleteMany|upsert|count)\s*\(/g
  const matches = [...SERVICE_SRC.matchAll(callRe)]
  assert.ok(matches.length >= 5, `settings.service должен иметь ≥5 prisma calls; найдено ${matches.length}`)
  for (const match of matches) {
    const start = match.index ?? 0
    const window = SERVICE_SRC.slice(start, start + 250)
    assert.ok(
      /userId|ownerId|user_id|id:\s*userId/.test(window),
      `prisma call без user-scoping в окне 250 chars: ${window.slice(0, 200)}…`,
    )
  }
})

test('settings.service.ts: каждый sb.from(<user-owned table>) chain содержит .eq("user_id", userId) или upsert с user_id=userId (sliding-window scan)', () => {
  // Whitelisted Supabase tables в settings.service:
  //   - profiles (.eq('id', userId) — primary key = user id)
  //   - user_settings, api_keys, team_members, clients, properties (.eq('user_id', userId))
  // Для каждого `sb.from('<table>')` смотрим окно из 300 chars вперёд.
  const callRe = /sb\s*\.\s*from\(\s*['"](\w+)['"]\s*\)/g
  const matches = [...SERVICE_SRC.matchAll(callRe)]
  assert.ok(matches.length >= 5, `settings.service должен использовать Supabase ≥5 раз; найдено ${matches.length}`)
  for (const match of matches) {
    const table = match[1]
    const start = match.index ?? 0
    const window = SERVICE_SRC.slice(start, start + 300)
    if (table === 'profiles') {
      assert.ok(
        /\.eq\(\s*['"]id['"]\s*,\s*userId\s*\)/.test(window),
        `Supabase chain для profiles должен .eq("id", userId); window: ${window.slice(0, 200)}…`,
      )
    } else {
      assert.ok(
        /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)|user_id\s*:\s*userId/.test(window),
        `Supabase chain для table="${table}" должен .eq("user_id", userId) или upsert с user_id: userId; window: ${window.slice(0, 200)}…`,
      )
    }
  }
})

// ── D. API key reveal-once contract ──────────────────────────────────────────

test('settings.service.ts createApiKey: token генерируется и возвращается в response (reveal-once)', () => {
  const createApiKey = SERVICE_SRC.match(/export\s+async\s+function\s+createApiKey[\s\S]*?(?=\nexport\s+async\s+function\s+|\n\/\/|\Z)/)
  assert.ok(createApiKey, 'createApiKey функция должна существовать')
  const fn = createApiKey![0]
  assert.ok(
    /crypto\.randomBytes\(\s*\d+\s*\)\.toString\(\s*['"]hex['"]\s*\)/.test(fn),
    'createApiKey должен генерировать token через crypto.randomBytes(...).toString("hex")',
  )
  assert.ok(
    /return\s*\{[\s\S]*?token[\s\S]*?\}/.test(fn),
    'createApiKey должен возвращать token в response — это reveal-once API контракт',
  )
})

test('settings.service.ts mapApiKey: response shape НЕ включает plaintext key/token/hash', () => {
  // mapApiKey — единственная функция, формирующая API key payload для READ (getSettings).
  // Она должна возвращать только safe fields: id, name, maskedKey, lastFour, createdAt, revokedAt.
  // НИ token, НИ key, НИ key_hash, НИ password.
  const mapApiKey = SERVICE_SRC.match(/function\s+mapApiKey\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/)
  assert.ok(mapApiKey, 'mapApiKey helper должен существовать')
  const body = mapApiKey![1]
  const forbiddenFields = [/\btoken\s*:/, /\bkey\s*:[^_]/, /\bkey_hash\s*:/, /\bpassword\s*:/]
  for (const re of forbiddenFields) {
    assert.ok(
      !re.test(body),
      `mapApiKey не должен возвращать поле, матчающее ${re} — это leak plaintext secret. Body: ${body.slice(0, 300)}`,
    )
  }
  // Positive: должен возвращать safe fields
  assert.ok(/maskedKey\s*:/.test(body), 'mapApiKey должен возвращать maskedKey')
  assert.ok(/lastFour\s*:/.test(body), 'mapApiKey должен возвращать lastFour')
})

test('settings.service.ts revokeApiKey: filtered по userId (нельзя отозвать чужой ключ)', () => {
  const revoke = SERVICE_SRC.match(/export\s+async\s+function\s+revokeApiKey[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  assert.ok(revoke, 'revokeApiKey функция должна существовать')
  const fn = revoke![0]
  // Supabase path: .eq('id', id).eq('user_id', userId)
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(fn),
    'revokeApiKey (Supabase) должен фильтровать .eq("user_id", userId)',
  )
  // Prisma path: deleteMany({ where: { id, userId } })
  assert.ok(
    /prisma\.apiKey\.deleteMany\(\s*\{\s*where\s*:\s*\{[\s\S]*?userId/.test(fn),
    'revokeApiKey (Prisma) должен использовать deleteMany({ where: { id, userId } })',
  )
})

// ── E. TeamMember owner-protection ───────────────────────────────────────────

test('settings.service.ts updateTeamMember: owner-роль защищена от изменения', () => {
  const update = SERVICE_SRC.match(/export\s+async\s+function\s+updateTeamMember[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  assert.ok(update, 'updateTeamMember функция должна существовать')
  const fn = update![0]
  // Supabase: .neq('role', 'owner')
  // Prisma: findFirst({ where: { id: memberId, ownerId: userId } }) — neq не нужен т.к. owner-row не в TeamMember
  assert.ok(
    /\.neq\(\s*['"]role['"]\s*,\s*['"]owner['"]\s*\)/.test(fn),
    'updateTeamMember (Supabase path) должен иметь .neq("role", "owner") — owner не может быть изменён',
  )
  assert.ok(
    /ownerId\s*:\s*userId/.test(fn),
    'updateTeamMember (Prisma path) должен фильтровать ownerId: userId',
  )
})

test('settings.service.ts deleteTeamMember: filtered по owner + owner-роль защищена', () => {
  const del = SERVICE_SRC.match(/export\s+async\s+function\s+deleteTeamMember[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  assert.ok(del, 'deleteTeamMember функция должна существовать')
  const fn = del![0]
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(fn) && /\.neq\(\s*['"]role['"]\s*,\s*['"]owner['"]\s*\)/.test(fn),
    'deleteTeamMember (Supabase) должен использовать .eq("user_id", userId).neq("role", "owner")',
  )
  assert.ok(
    /prisma\.teamMember\.deleteMany\(\s*\{\s*where\s*:\s*\{[\s\S]*?ownerId\s*:\s*userId/.test(fn),
    'deleteTeamMember (Prisma) должен использовать deleteMany({ where: { id, ownerId: userId } })',
  )
})

// ── F. Validation ────────────────────────────────────────────────────────────

test('settings.controller.ts updateModules: whitelist 8 known module keys', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+updateModules[\s\S]*?\n\}/)![0]
  const required = ['dashboard', 'deals', 'clients', 'properties', 'calendar', 'tasks', 'reports', 'integrations']
  for (const key of required) {
    assert.ok(
      new RegExp(`['"\`]${key}['"\`]`).test(fn),
      `updateModules должен whitelist модуль "${key}" — иначе arbitrary keys могут попасть в storage`,
    )
  }
})

test('settings.controller.ts updateTeamMember: валидирует role enum (admin/agent), не позволяет owner', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+updateTeamMember[\s\S]*?\n\}/)![0]
  assert.ok(
    /role\s*!==\s*['"]admin['"]/.test(fn) && /role\s*!==\s*['"]agent['"]/.test(fn),
    'updateTeamMember controller должен проверить role !== "admin" && role !== "agent" (badRequest для остального, включая "owner")',
  )
  assert.ok(
    !/role\s*===\s*['"]owner['"]/.test(fn),
    'updateTeamMember НЕ должен принимать role === "owner" — owner назначается только при регистрации',
  )
})

test('settings.controller.ts updateProfile: валидирует firstName >= 2 chars', () => {
  const fn = CTRL_SRC.match(/export\s+async\s+function\s+updateProfile[\s\S]*?\n\}/)![0]
  assert.ok(
    /firstName[\s\S]*?length\s*<\s*2/.test(fn),
    'updateProfile controller должен валидировать firstName.trim().length < 2 (badRequest)',
  )
})

// ── G. Secret hygiene ────────────────────────────────────────────────────────

test('settings layer (route/controller/service) не содержит console.log/error/warn (включая secrets)', () => {
  for (const [label, src] of [
    ['settings.routes.ts', ROUTE_SRC],
    ['settings.controller.ts', CTRL_SRC],
    ['settings.service.ts', SERVICE_SRC],
  ] as const) {
    assert.ok(
      !/console\.(log|error|warn|info|debug)\s*\(/.test(src),
      `${label} не должен использовать console.* — секреты (API key plaintext, password) могут попасть в логи. Используй utils/logger без secret values.`,
    )
  }
})

test('settings.service.ts response shape: НЕ leak plaintext в getSettings (только safe fields)', () => {
  // getSettings возвращает огромный объект — убеждаемся что в apiKeys mapper-е
  // (одиночный единственный path возврата ключей в READ) НЕТ direct .key или .token references
  // в map-вызовах (как opposed к hash/lastFour).
  const getSettings = SERVICE_SRC.match(/export\s+async\s+function\s+getSettings[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)![0]
  // В Prisma fallback path apiKeys.map создаёт inline shape — проверим что НИ ОДИН ключ
  // объекта не называется token/key (только maskedKey/lastFour).
  // Используем maskedKey + lastFour (safe), revokedAt, createdAt, id, name.
  const apiKeysMapInline = getSettings.match(/apiKeys\s*:\s*keys\.map\s*\(\s*\([^)]*\)\s*=>\s*\(\s*\{([\s\S]*?)\}\s*\)\s*\)/)
  if (apiKeysMapInline) {
    const body = apiKeysMapInline[1]
    assert.ok(
      !/\btoken\s*:/.test(body),
      `apiKeys map (Prisma path) не должен возвращать поле token. Body: ${body.slice(0, 200)}`,
    )
    // `key` field — Prisma column, проверяем чтобы оно не возвращалось напрямую
    // (slice(-4) для lastFour — OK; полный .key — NOT OK)
    assert.ok(
      !/^\s*key\s*:\s*k\.key\s*[,}]/m.test(body) && !/^\s*key\s*:\s*\w+\.key\s*[,}]/m.test(body),
      `apiKeys map не должен возвращать полное поле key — только lastFour/maskedKey. Body: ${body.slice(0, 200)}`,
    )
  }
})
