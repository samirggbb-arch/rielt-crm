import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Backend test gaps contract tests (BACKEND-TEST-GAPS-1 — audit R6/R12)
//
// Closes remaining backend test gaps identified during Block 3:
//   - analytics endpoint (R6) — `/api/analytics` без dedicated test file
//   - deals CSV export (R12) — `/api/deals/export.csv` без CSV-shape tests
//   - property photo delete — `DELETE /api/properties/:id/photos/:photoId`
//     без dedicated ownership-around-photos test
//
// Все три surfaces проверены аудитом — никаких P0/P1 findings. Этот файл
// pin-ит invariants source-scan тестами чтобы будущие изменения не сломали
// ownership/escaping/header-Content-Type-attachment контракты.
//
// 3 P3 findings documented как PINNED DEFERRED (не fixed, runtime correct
// по существу):
//   F1 — csvEscape использует always-quote стратегию (relies on CSV quoted-
//        string standard для commas/newlines). Standard-compliant; future
//        DEALS-CSV-ESCAPE-EXPLICIT-1 если нужен explicit comma/newline handling.
//   F2 — exportDealsCsv не имеет row limit (no `take: N` / no pagination).
//        Большой user → большой response. Future DEALS-CSV-EXPORT-LIMIT-1.
//   F3 — deletePhoto только удаляет Prisma row, не cleanup external storage
//        (CDN/S3/bucket). Future PROPERTY-PHOTO-STORAGE-CLEANUP-1 если
//        orphan files matter.
//
// Source-scan based. Mirrors AVITO/TELEGRAM/SETTINGS contract pattern.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readBackend(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const ANALYTICS_ROUTE_SRC = readBackend('src/routes/analytics.routes.ts')
const ANALYTICS_CTRL_SRC = readBackend('src/controllers/analytics.controller.ts')
const ANALYTICS_SVC_SRC = readBackend('src/services/analytics.service.ts')
const DEALS_ROUTE_SRC = readBackend('src/routes/deals.routes.ts')
const DEALS_CTRL_SRC = readBackend('src/controllers/deals.controller.ts')
const DEALS_SVC_SRC = readBackend('src/services/deals.service.ts')
const PROPERTIES_ROUTE_SRC = readBackend('src/routes/properties.routes.ts')
const PROPERTIES_CTRL_SRC = readBackend('src/controllers/properties.controller.ts')
const PROPERTIES_SVC_SRC = readBackend('src/services/properties.service.ts')

// ── A. Analytics contracts (R6) ──────────────────────────────────────────────

test('analytics.routes.ts: route protected by authMiddleware на router-уровне', () => {
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from/.test(ANALYTICS_ROUTE_SRC),
    'analytics.routes.ts должен импортировать authMiddleware',
  )
  assert.ok(
    /router\.use\(\s*authMiddleware\s*\)/.test(ANALYTICS_ROUTE_SRC),
    'analytics.routes.ts должен делать router.use(authMiddleware)',
  )
  // Не должен использовать isAdminMiddleware — это user-owned analytics
  assert.ok(
    !/isAdminMiddleware/.test(ANALYTICS_ROUTE_SRC),
    'analytics route не должен использовать isAdminMiddleware (user-owned аналитика)',
  )
})

test('analytics.controller.ts: вызывает getAnalytics(req.userId!) + graceful fallback на emptyAnalytics()', () => {
  // Owner-scope: req.userId! (никогда не req.body.userId)
  assert.ok(
    /getAnalytics\(\s*req\.userId!\s*\)/.test(ANALYTICS_CTRL_SRC),
    'analytics controller должен вызывать getAnalytics(req.userId!) (server-resolved owner)',
  )
  // Graceful fallback на error → emptyAnalytics() возвращается чтобы dashboard
  // не сломался при первичной нехватке данных / Supabase outage
  assert.ok(
    /emptyAnalytics\(\)/.test(ANALYTICS_CTRL_SRC),
    'analytics controller должен иметь graceful fallback на emptyAnalytics()',
  )
  // НЕ leak err.stack / err.message в response
  const responseCalls = [...ANALYTICS_CTRL_SRC.matchAll(/res\.(?:status\(\s*\d+\s*\)\.)?(?:json|send)\(([^)]*)\)/g)]
  for (const call of responseCalls) {
    assert.ok(
      !/err\.(stack|message)|stack\s*:/.test(call[1]),
      `analytics controller response не должен leak err.*: ${call[0].slice(0, 200)}`,
    )
  }
})

test('analytics.service.ts: оба paths (Supabase + Prisma fallback) фильтруют by user_id / userId', () => {
  const fnIdx = ANALYTICS_SVC_SRC.search(/export\s+async\s+function\s+getAnalytics/)
  assert.ok(fnIdx > 0, 'getAnalytics должен быть exported')
  const fnSrc = ANALYTICS_SVC_SRC.slice(fnIdx)
  // Supabase path: .eq('user_id', userId) минимум для deals и deal_showings
  const supabaseEqMatches = [...fnSrc.matchAll(/\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/g)]
  assert.ok(
    supabaseEqMatches.length >= 2,
    `analytics.service.ts Supabase path должен .eq("user_id", userId) ≥2 раз (deals + deal_showings); найдено ${supabaseEqMatches.length}`,
  )
  // Prisma fallback path: prisma.deal.findMany({ where: { userId } })
  assert.ok(
    /prisma\.deal\.findMany\(\s*\{\s*where\s*:\s*\{[\s\S]{0,80}?userId[\s\S]{0,20}\}/.test(fnSrc),
    'analytics.service.ts Prisma fallback должен prisma.deal.findMany({ where: { userId } })',
  )
})

test('analytics.service.ts: response shape только numeric aggregates (никаких PII fields)', () => {
  // buildAnalytics и emptyAnalytics формируют shape { kpi, revenueChart, funnel }
  // с numeric values. Защита от случайного добавления PII (email/phone/password)
  // в analytics response.
  // Используем window-scan vs regex match (return statement содержит nested
  // objects — balanced-brace regex брittle). Каждая функция занимает <1500 chars.
  const buildIdx = ANALYTICS_SVC_SRC.search(/function\s+buildAnalytics/)
  const emptyIdx = ANALYTICS_SVC_SRC.search(/export\s+function\s+emptyAnalytics/)
  assert.ok(buildIdx > 0 && emptyIdx > 0, 'buildAnalytics + emptyAnalytics должны быть defined')

  const expectedKeys = ['kpi', 'revenueChart', 'funnel']
  const forbiddenKeys = ['email', 'phone', 'password', 'apiKey', 'access_token', 'refresh_token', 'rawText', 'prompt']

  for (const [label, startIdx] of [
    ['buildAnalytics', buildIdx],
    ['emptyAnalytics', emptyIdx],
  ] as const) {
    // Take whole function window — стопится на следующем top-level function
    // или end-of-file.
    const nextFnIdx = ANALYTICS_SVC_SRC.indexOf('\nfunction', startIdx + 20)
    const nextExportIdx = ANALYTICS_SVC_SRC.indexOf('\nexport', startIdx + 20)
    const end = [nextFnIdx, nextExportIdx].filter((i) => i > 0).reduce((min, i) => Math.min(min, i), ANALYTICS_SVC_SRC.length)
    const fnBody = ANALYTICS_SVC_SRC.slice(startIdx, end)
    // Expected top-level response keys присутствуют как object keys (`kpi:`, etc.)
    // Accept либо explicit `key:` либо shorthand `key,`/`key }`/`key\n`.
    for (const key of expectedKeys) {
      const re = new RegExp(`\\b${key}\\b\\s*(?::|[,}\\n])`)
      assert.ok(
        re.test(fnBody),
        `${label} body должен содержать "${key}" (response shape key, explicit или shorthand). Body window: ${fnBody.slice(0, 300)}`,
      )
    }
    // Forbidden PII/secret keys НЕ должны появляться как object keys в response
    for (const key of forbiddenKeys) {
      assert.ok(
        !new RegExp(`\\b${key}\\b\\s*(?::|[,}\\n])`).test(fnBody),
        `${label} body не должен leak PII/secret поле "${key}". Found в: ${fnBody.slice(0, 300)}`,
      )
    }
  }
})

// ── B. Deals CSV export contracts (R12) ──────────────────────────────────────

test('deals.routes.ts: GET /export.csv route exists под authMiddleware', () => {
  assert.ok(
    /router\.use\(\s*authMiddleware\s*\)/.test(DEALS_ROUTE_SRC),
    'deals.routes.ts должен mounted authMiddleware на router-уровне',
  )
  assert.ok(
    /router\.get\(\s*['"]\/export\.csv['"]\s*,\s*dealsController\.exportCsv\s*\)/.test(DEALS_ROUTE_SRC),
    'GET /export.csv route должен делегировать в dealsController.exportCsv',
  )
})

test('deals.controller.ts exportCsv: sets Content-Type text/csv + Content-Disposition attachment + UTF-8 BOM + delegates с req.userId!', () => {
  const fn = DEALS_CTRL_SRC.match(/export\s+async\s+function\s+exportCsv[\s\S]*?\n\}/)
  assert.ok(fn, 'exportCsv controller должен существовать')
  const fnSrc = fn![0]
  // Owner-scope: req.userId! (server-resolved)
  assert.ok(
    /exportDealsCsv\(\s*req\.userId!\s*\)/.test(fnSrc),
    'exportCsv должен вызывать exportDealsCsv(req.userId!) — никогда не req.body.userId',
  )
  // Headers
  assert.ok(
    /Content-Type[\s\S]{0,30}?text\/csv/.test(fnSrc),
    'exportCsv должен setHeader Content-Type: text/csv',
  )
  assert.ok(
    /charset=utf-8/.test(fnSrc),
    'exportCsv должен setHeader Content-Type включающий charset=utf-8 (поддержка кириллицы)',
  )
  assert.ok(
    /Content-Disposition[\s\S]{0,30}?attachment/.test(fnSrc) && /filename=/.test(fnSrc),
    'exportCsv должен setHeader Content-Disposition: attachment; filename=...',
  )
  // UTF-8 BOM (﻿) — нужен для корректного открытия в Excel
  assert.ok(
    /['"`]\\uFEFF['"`]|\\uFEFF/.test(fnSrc),
    'exportCsv должен prepend UTF-8 BOM (\\uFEFF) к CSV body для Excel-compatibility',
  )
})

test('deals.service.ts csvEscape: handles null/undefined → empty string + escapes " → "" + wraps в "..."', () => {
  const fnMatch = DEALS_SVC_SRC.match(/function\s+csvEscape\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/)
  assert.ok(fnMatch, 'csvEscape helper должен существовать в deals.service.ts')
  const body = fnMatch![1]
  // null/undefined handling: text = value === null || value === undefined ? '' : String(value)
  assert.ok(
    /(?:===\s*null[\s\S]{0,40}===\s*undefined|null\s*\|\|[\s\S]{0,30}undefined)/.test(body),
    'csvEscape должен handles null AND undefined (mapped to empty string)',
  )
  // Quote escape: .replace(/"/g, '""')
  assert.ok(
    /\.replace\(\s*\/"\/g\s*,\s*['"]""['"]\s*\)/.test(body),
    'csvEscape должен escape " → "" через .replace(/"/g, \'""\')',
  )
  // Wrap в quotes — это handles commas + newlines per CSV standard
  assert.ok(
    /`"\$\{[^}]+\}"`|'"'\s*\+/.test(body),
    'csvEscape должен wrap result в "..." (per CSV standard это handles запятые и newline-в-field)',
  )
})

test('deals.service.ts exportDealsCsv: использует listDeals(userId) (user-scoped) + 9-column whitelist headers', () => {
  const fnIdx = DEALS_SVC_SRC.search(/export\s+async\s+function\s+exportDealsCsv/)
  assert.ok(fnIdx > 0, 'exportDealsCsv должен быть exported')
  const fnSrc = DEALS_SVC_SRC.slice(fnIdx, fnIdx + 800)
  // Owner-scope: listDeals(userId)
  assert.ok(
    /listDeals\(\s*userId\s*\)/.test(fnSrc),
    'exportDealsCsv должен вызывать listDeals(userId) — re-uses user-scoped existing query',
  )
  // Whitelist headers (Russian column names)
  const expectedHeaders = ['Название', 'Этап', 'Статус', 'Клиент', 'Телефон', 'Объект', 'Сумма', 'Комиссия %', 'Создано']
  for (const header of expectedHeaders) {
    assert.ok(
      new RegExp(`['"\`]${header.replace('%', '\\%')}['"\`]`).test(fnSrc),
      `exportDealsCsv должен содержать column header "${header}" в whitelist`,
    )
  }
})

test('deals.service.ts exportDealsCsv: 0 forbidden fields в CSV mapping (password/token/secret/apiKey/access_token/refresh_token)', () => {
  const fnIdx = DEALS_SVC_SRC.search(/export\s+async\s+function\s+exportDealsCsv/)
  const fnSrc = DEALS_SVC_SRC.slice(fnIdx, fnIdx + 800)
  const forbidden = ['password', 'apiKey', 'api_key', 'access_token', 'refresh_token', 'client_secret', 'rawText', 'prompt']
  for (const field of forbidden) {
    // ищем как property access (e.g. d.password, d.token) либо квадратные скобки
    const propAccessRe = new RegExp(`\\bd\\.${field}\\b|\\['"]${field}['"]\\]`)
    assert.ok(
      !propAccessRe.test(fnSrc),
      `exportDealsCsv не должен включать поле "${field}" в CSV row mapping`,
    )
  }
})

test('deals.routes.ts: GET /export.csv mounted ПЕРЕД route /:id (избегает collision с GET /:id)', () => {
  // Important Express routing detail: GET /export.csv должен идти ПЕРЕД GET /:id
  // иначе express попытается match `id = "export.csv"` и getOne handler примет это.
  const exportIdx = DEALS_ROUTE_SRC.search(/router\.get\(\s*['"]\/export\.csv['"]/)
  const getOneIdx = DEALS_ROUTE_SRC.search(/router\.get\(\s*['"]\/:id['"]/)
  assert.ok(exportIdx > 0, 'GET /export.csv route должен существовать')
  assert.ok(getOneIdx > 0, 'GET /:id route должен существовать')
  assert.ok(
    exportIdx < getOneIdx,
    `GET /export.csv должен быть mounted ПЕРЕД GET /:id (избегает collision); export@${exportIdx} getOne@${getOneIdx}`,
  )
})

// ── C. Property photo delete contracts ──────────────────────────────────────

test('properties.routes.ts: DELETE /:id/photos/:photoId под authMiddleware', () => {
  assert.ok(
    /router\.use\(\s*authMiddleware\s*\)/.test(PROPERTIES_ROUTE_SRC),
    'properties.routes.ts должен mount authMiddleware на router-уровне',
  )
  assert.ok(
    /router\.delete\(\s*['"]\/:id\/photos\/:photoId['"]\s*,\s*propertiesController\.removePhoto\s*\)/.test(PROPERTIES_ROUTE_SRC),
    'DELETE /:id/photos/:photoId должен делегировать в propertiesController.removePhoto',
  )
})

test('properties.controller.ts removePhoto: server-resolved propertyId + photoId + req.userId! (никаких storagePath из body)', () => {
  const fn = PROPERTIES_CTRL_SRC.match(/export\s+async\s+function\s+removePhoto[\s\S]*?\n\}/)
  assert.ok(fn, 'removePhoto controller должен существовать')
  const fnSrc = fn![0]
  // Передаёт propertyId + photoId + userId (из params + JWT)
  assert.ok(
    /propertiesService\.deletePhoto\(\s*[\s\S]{0,200}?req\.params\[\s*['"]id['"]\s*\]/.test(fnSrc),
    'removePhoto должен извлечь propertyId из req.params[\'id\']',
  )
  assert.ok(
    /req\.params\[\s*['"]photoId['"]\s*\]/.test(fnSrc),
    'removePhoto должен извлечь photoId из req.params[\'photoId\']',
  )
  assert.ok(
    /req\.userId!/.test(fnSrc),
    'removePhoto должен передавать req.userId! (server-resolved owner)',
  )
  // НЕ доверяет storagePath / publicUrl / path из body
  assert.ok(
    !/req\.body\??\.(storagePath|publicUrl|path|filename)/.test(fnSrc),
    'removePhoto НЕ должен принимать storagePath/publicUrl/path/filename из req.body (защита от arbitrary storage deletion)',
  )
})

test('properties.service.ts deletePhoto: ownership check (fetchProperty) ПЕРЕД prisma.propertyPhoto.deleteMany', () => {
  const fnIdx = PROPERTIES_SVC_SRC.search(/export\s+async\s+function\s+deletePhoto/)
  assert.ok(fnIdx > 0, 'deletePhoto service function должен существовать')
  const fnSrc = PROPERTIES_SVC_SRC.slice(fnIdx, fnIdx + 400)
  const ownershipIdx = fnSrc.search(/fetchProperty\(\s*propertyId\s*,\s*userId\s*\)/)
  const deleteIdx = fnSrc.search(/prisma\.propertyPhoto\.deleteMany/)
  assert.ok(ownershipIdx > 0, 'deletePhoto должен вызывать fetchProperty(propertyId, userId) (ownership check)')
  assert.ok(deleteIdx > 0, 'deletePhoto должен вызывать prisma.propertyPhoto.deleteMany')
  assert.ok(
    ownershipIdx < deleteIdx,
    `deletePhoto: fetchProperty (ownership) должен предшествовать deleteMany; ownership@${ownershipIdx} delete@${deleteIdx}`,
  )
})

test('properties.service.ts deletePhoto: prisma.propertyPhoto.deleteMany double-scoped {id, propertyId}', () => {
  // Защита от case: пользователь A owns propertyA с photoX; пользователь B
  // owns propertyB; если bug позволяет B вызвать deletePhoto(propertyA, photoX),
  // double-scope `{id: photoX, propertyId: propertyA}` гарантирует что delete
  // matches только если photo действительно принадлежит указанному property.
  // Хотя ownership check выше также защищает, double-scope — defense-in-depth.
  const fnIdx = PROPERTIES_SVC_SRC.search(/export\s+async\s+function\s+deletePhoto/)
  const fnSrc = PROPERTIES_SVC_SRC.slice(fnIdx, fnIdx + 400)
  assert.ok(
    /prisma\.propertyPhoto\.deleteMany\(\s*\{\s*where\s*:\s*\{[\s\S]{0,100}?id\s*:\s*photoId[\s\S]{0,80}?propertyId/.test(fnSrc),
    'deletePhoto должен использовать prisma.propertyPhoto.deleteMany({ where: { id: photoId, propertyId } }) — double-scope',
  )
})

// ── D. PINNED DEFERRED (fail-when-regressed) ─────────────────────────────────

test('PINNED — F1: csvEscape использует always-quote strategy (relies on CSV quoted-string standard для commas/newlines)', () => {
  // Текущая стратегия: wrap всё в "..." → CSV standard interprets commas и
  // newlines внутри quoted fields literally. Это standard-compliant но может
  // surprise readers. Future DEALS-CSV-ESCAPE-EXPLICIT-1 (если нужен explicit
  // .replace(',', '\\,') + .replace('\n', '\\n')) — обновить тест.
  const fnMatch = DEALS_SVC_SRC.match(/function\s+csvEscape\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/)
  const body = fnMatch![1]
  // PINNED: НЕТ explicit comma/newline handling — только wrap в quotes
  assert.ok(
    !/replace\(\s*\/[\\,]\/g/.test(body),
    'PINNED F1: csvEscape ПОКА не имеет explicit comma escape. После DEALS-CSV-ESCAPE-EXPLICIT-1 — обнови тест.',
  )
  assert.ok(
    !/replace\(\s*\/\\n\/g/.test(body),
    'PINNED F1: csvEscape ПОКА не имеет explicit newline escape. После DEALS-CSV-ESCAPE-EXPLICIT-1 — обнови тест.',
  )
})

test('PINNED — F2: exportDealsCsv не имеет row limit (no take/skip) — future DEALS-CSV-EXPORT-LIMIT-1', () => {
  // PINNED: текущая imp выгружает всех deals user-а без pagination. Большой
  // user → большой response. После DEALS-CSV-EXPORT-LIMIT-1 (chunked download
  // или limit param) — обнови тест.
  const fnIdx = DEALS_SVC_SRC.search(/export\s+async\s+function\s+exportDealsCsv/)
  const fnSrc = DEALS_SVC_SRC.slice(fnIdx, fnIdx + 600)
  assert.ok(
    !/take\s*:\s*\d+|limit\s*:\s*\d+/.test(fnSrc),
    'PINNED F2: exportDealsCsv ПОКА не имеет take/limit (нет row cap). После DEALS-CSV-EXPORT-LIMIT-1 — обнови тест.',
  )
})

test('PINNED — F3: deletePhoto только удаляет Prisma row, не cleanup external storage — future PROPERTY-PHOTO-STORAGE-CLEANUP-1', () => {
  // PINNED: текущая imp удаляет только DB row через propertyPhoto.deleteMany.
  // External storage (S3/Supabase Storage/CDN) НЕ touched — orphan files могут
  // накапливаться. Acceptable для current MVP scale (URLs hosted externally).
  // После PROPERTY-PHOTO-STORAGE-CLEANUP-1 (call to storage delete API) —
  // обнови тест.
  const fnIdx = PROPERTIES_SVC_SRC.search(/export\s+async\s+function\s+deletePhoto/)
  const fnSrc = PROPERTIES_SVC_SRC.slice(fnIdx, fnIdx + 400)
  // PINNED: НЕТ supabase.storage / sb.storage / aws / s3 / cdn cleanup calls
  assert.ok(
    !/supabase\.storage|sb\.storage|\.storage\.from\(|aws-sdk|s3\.deleteObject/.test(fnSrc),
    'PINNED F3: deletePhoto ПОКА не cleanup external storage. После PROPERTY-PHOTO-STORAGE-CLEANUP-1 — обнови тест.',
  )
})
