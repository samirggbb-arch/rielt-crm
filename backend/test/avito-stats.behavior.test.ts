import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito stats helpers + sync call shape.
// **Updated by AVITO-STATS-EXTRACT-1 / BL-205** — `syncPropertyStats` was
// moved from `avito.service.ts` to
// `backend/src/services/avito/avito-stats.service.ts`. The wrapper in
// `avito.service.ts` keeps the public `avitoService.syncPropertyStats(...)`
// path via the BL-203B DI factory pattern. Section 5 source-scan pins now
// target the new module; sections 1-4 (mirror tests) are unchanged.
//
// Source: backend/src/services/avito/avito-stats.service.ts (helper body)
//         backend/src/services/avito.service.ts (compatibility wrapper)
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)
const AVITO_STATS_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-stats.service.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)

// ─── Mirrors ─────────────────────────────────────────────────────────────

function mirrorText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function mirrorNumberOrZero(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

function mirrorToIsoOrNow(value?: string | null) {
  const parsed = value ? new Date(value) : new Date()
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
}

function mirrorToArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : []
}

// ─── 1. text() helper ───────────────────────────────────────────────────

test('text: trims and returns string, null for empty/whitespace', () => {
  assert.equal(mirrorText('hello'), 'hello')
  assert.equal(mirrorText('  trimmed  '), 'trimmed')
  assert.equal(mirrorText(''), null)
  assert.equal(mirrorText('   '), null)
})

test('text: non-string inputs → null (no coercion)', () => {
  assert.equal(mirrorText(42), null)
  assert.equal(mirrorText(true), null)
  assert.equal(mirrorText(null), null)
  assert.equal(mirrorText(undefined), null)
  assert.equal(mirrorText({ x: 1 }), null)
})

// ─── 2. numberOrZero() helper ───────────────────────────────────────────

test('numberOrZero: finite number → number', () => {
  assert.equal(mirrorNumberOrZero(42), 42)
  assert.equal(mirrorNumberOrZero(0), 0)
  assert.equal(mirrorNumberOrZero(-5.5), -5.5)
  assert.equal(mirrorNumberOrZero(1_000_000), 1_000_000)
})

test('numberOrZero: numeric string → number', () => {
  assert.equal(mirrorNumberOrZero('42'), 42)
  assert.equal(mirrorNumberOrZero('3.14'), 3.14)
})

test('numberOrZero: null / undefined / empty string → 0 (?? 0 fallback)', () => {
  assert.equal(mirrorNumberOrZero(null), 0)
  assert.equal(mirrorNumberOrZero(undefined), 0)
  // Number('') === 0 — pin the side effect.
  assert.equal(mirrorNumberOrZero(''), 0)
})

test('numberOrZero: non-numeric string / NaN / Infinity → 0 (Number.isFinite guard)', () => {
  assert.equal(mirrorNumberOrZero('abc'), 0)
  assert.equal(mirrorNumberOrZero(NaN), 0)
  assert.equal(mirrorNumberOrZero(Infinity), 0)
  assert.equal(mirrorNumberOrZero(-Infinity), 0)
})

// ─── 3. toIsoOrNow() helper ─────────────────────────────────────────────

test('toIsoOrNow: valid ISO date string → re-serialised ISO', () => {
  const input = '2026-06-05T12:00:00.000Z'
  assert.equal(mirrorToIsoOrNow(input), '2026-06-05T12:00:00.000Z')
})

test('toIsoOrNow: null / undefined → ISO of current time', () => {
  const before = Date.now()
  const result = mirrorToIsoOrNow(null)
  const after = Date.now()
  const resultMs = new Date(result).getTime()
  assert.ok(resultMs >= before && resultMs <= after, `null input should return current ISO; got ${result}`)
})

test('toIsoOrNow: invalid date string falls back to current time ISO', () => {
  const before = Date.now()
  const result = mirrorToIsoOrNow('not-a-date')
  const after = Date.now()
  const resultMs = new Date(result).getTime()
  assert.ok(resultMs >= before && resultMs <= after, `invalid input should fall back to current ISO; got ${result}`)
})

// ─── 4. toArray() helper ────────────────────────────────────────────────

test('toArray: array of objects → array of objects', () => {
  assert.deepEqual(mirrorToArray([{ a: 1 }, { b: 2 }]), [{ a: 1 }, { b: 2 }])
})

test('toArray: array containing primitives drops them', () => {
  // Filter requires `typeof === "object" && !== null`.
  assert.deepEqual(mirrorToArray([{ a: 1 }, 'string', 42, null, undefined]), [{ a: 1 }])
})

test('toArray: non-array → empty array', () => {
  assert.deepEqual(mirrorToArray('not-array'), [])
  assert.deepEqual(mirrorToArray(null), [])
  assert.deepEqual(mirrorToArray(undefined), [])
  assert.deepEqual(mirrorToArray({ length: 1 }), [])
})

test('toArray: arrays of arrays drop nested arrays (typeof Array === "object", so they pass the typeof check) — pinned reality', () => {
  // In JS `typeof [] === "object"` so the filter actually KEEPS nested
  // arrays. Pin the current behaviour so a future agent who tries to
  // tighten the filter notices.
  const result = mirrorToArray([[1, 2], { keep: true }])
  assert.equal(result.length, 2)
})

// ─── 5. syncPropertyStats — Avito API call + persistence shape pins (BL-205: targets avito-stats.service.ts) ─

test('source-scan: Avito stats endpoint URL template `/stats/v1/accounts/${account.avito_user_id}/items` preserved', () => {
  assert.ok(
    /['"`]\/stats\/v1\/accounts\/\$\{account\[['"]avito_user_id['"]\]\}\/items['"`]/.test(AVITO_STATS_SRC),
    'syncPropertyStats must POST to /stats/v1/accounts/${account[avito_user_id]}/items',
  )
})

test('source-scan: POST body shape `{ item_ids: [externalItemId], period: periodDays }` preserved', () => {
  assert.ok(
    /JSON\.stringify\(\s*\{\s*item_ids:\s*\[\s*externalItemId\s*\]\s*,\s*period:\s*periodDays\s*\}\s*\)/.test(AVITO_STATS_SRC),
    'syncPropertyStats body must remain JSON.stringify({ item_ids: [externalItemId], period: periodDays })',
  )
})

test('source-scan: response sources merged from result/items/data.items via toArray', () => {
  // The three Avito response shapes are merged: response.result,
  // response.items, response.data?.items. Pin each spread expression
  // directly against the full file source (block-extraction would trip
  // on nested `]` characters inside the literal).
  assert.ok(
    /\.\.\.toArray\(response\[['"]result['"]\]\)/.test(AVITO_STATS_SRC),
    'syncPropertyStats must spread `...toArray(response["result"])`',
  )
  assert.ok(
    /\.\.\.toArray\(response\[['"]items['"]\]\)/.test(AVITO_STATS_SRC),
    'syncPropertyStats must spread `...toArray(response["items"])`',
  )
  assert.ok(
    /\.\.\.toArray\(\(response\[['"]data['"]\][\s\S]*?\?\.\[['"]items['"]\]\)/.test(AVITO_STATS_SRC),
    'syncPropertyStats must spread `...toArray(response.data?.items)` (nested path)',
  )
})

test('source-scan: stat picked = items.find(matching externalItemId) || items[0] || {} (3-step fallback)', () => {
  assert.ok(
    /statsItems\.find\(\(item\)\s*=>\s*text\(item\[['"]item_id['"]\]\)\s*===\s*externalItemId\)\s*\|\|\s*statsItems\[0\]\s*\|\|\s*\{\}/.test(AVITO_STATS_SRC),
    'stat must be picked via `statsItems.find(item.item_id === externalItemId) || statsItems[0] || {}` chain',
  )
})

test('source-scan: StatsSummary literal type defines all 7 keys (periodDays, views, contacts, favorites, messages, calls, spend)', () => {
  // Pin the StatsSummary `type` literal declaration directly. This is
  // the schema the downstream upsert + return value mirror.
  for (const key of ['periodDays', 'views', 'contacts', 'favorites', 'messages', 'calls', 'spend']) {
    assert.ok(
      new RegExp(`\\b${key}:\\s*number`).test(AVITO_STATS_SRC),
      `StatsSummary type must continue to declare "${key}: number"`,
    )
  }
})

test('source-scan: summary const literal emits the 7 keys', () => {
  // Pin that the const summary literal also includes each field name —
  // the summary is what's returned to the frontend.
  for (const key of ['periodDays', 'views', 'contacts', 'favorites', 'messages', 'calls', 'spend']) {
    // periodDays is shorthand (`periodDays,`); others are explicit
    // `<key>: numberOrZero(...)`. Match either form.
    const re = new RegExp(
      key === 'periodDays'
        ? `\\bperiodDays\\s*,`
        : `\\b${key}:\\s*numberOrZero`,
    )
    assert.ok(re.test(AVITO_STATS_SRC), `summary literal must include "${key}"`)
  }
})

test('source-scan: each stats field wrapped in numberOrZero(stat[key]) (no raw passthrough)', () => {
  // Defensive: stats fields must coerce missing/NaN to 0. Pin each
  // wrapper call so a future agent can't silently drop one.
  for (const key of ['views', 'contacts', 'favorites', 'messages', 'calls', 'spend']) {
    assert.ok(
      new RegExp(`numberOrZero\\(\\(stat\\s+as\\s+Record<string,\\s+unknown>\\)\\[['"]${key}['"]\\]\\)`).test(AVITO_STATS_SRC),
      `summary.${key} must be wrapped in numberOrZero(stat[...]) — defensive contract`,
    )
  }
})

test('source-scan: upsert table `avito_item_stats_daily` with onConflict `publication_id,stat_date`', () => {
  assert.ok(
    /\.from\(\s*['"]avito_item_stats_daily['"]\s*\)\s*\.upsert/.test(AVITO_STATS_SRC),
    'syncPropertyStats must upsert into avito_item_stats_daily',
  )
  assert.ok(
    /onConflict:\s*['"]publication_id,stat_date['"]/.test(AVITO_STATS_SRC),
    'upsert conflict key must remain `publication_id,stat_date` (one row per publication per day)',
  )
})

test('source-scan: upsert row carries `raw_payload: stat` for debugging', () => {
  assert.ok(
    /raw_payload:\s*stat/.test(AVITO_STATS_SRC),
    'upsert row must include `raw_payload: stat` — debug surface',
  )
})

test('source-scan: post-stats publication update sets last_stats_sync_at + clears last_error', () => {
  assert.ok(
    /\.update\(\s*\{\s*last_stats_sync_at:\s*new Date\(\)\.toISOString\(\)\s*,\s*last_error:\s*null\s*\}\s*\)/.test(AVITO_STATS_SRC),
    'syncPropertyStats must update publication { last_stats_sync_at: now, last_error: null }',
  )
})

test('source-scan: AVITO_PUBLICATION_NOT_FOUND thrown twice — for missing row AND for null external_item_id', () => {
  // Two distinct throw sites both emit AVITO_PUBLICATION_NOT_FOUND.
  // Pin so a future agent who tries to introduce a new code surfaces.
  const throws = AVITO_STATS_SRC.match(/throw\s+new\s+Error\(\s*['"]AVITO_PUBLICATION_NOT_FOUND['"]\s*\)/g) ?? []
  assert.equal(
    throws.length, 2,
    `syncPropertyStats must throw AVITO_PUBLICATION_NOT_FOUND in exactly 2 places (missing row + null external_item_id); got ${throws.length}`,
  )
})

test('source-scan: stat_date uses today via `new Date().toISOString().slice(0, 10)` (YYYY-MM-DD)', () => {
  assert.ok(
    /new Date\(\)\.toISOString\(\)\.slice\(0,\s*10\)/.test(AVITO_STATS_SRC),
    'stat_date must use new Date().toISOString().slice(0, 10) — YYYY-MM-DD literal pinned',
  )
})

// ─── 6. user_id ownership scoping on publication lookup ─────────────────

test('source-scan: publication lookup scoped by user_id AND property_id', () => {
  // BL-188 carry-over but worth pinning explicitly for syncPropertyStats.
  const block = AVITO_STATS_SRC.match(/syncPropertyStats[\s\S]*?\.from\(\s*['"]avito_publications['"]\s*\)[\s\S]*?\.maybeSingle\(\)/)?.[0] ?? ''
  assert.ok(block.length > 0, 'syncPropertyStats publication lookup not found')
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(block),
    'publication lookup must scope by user_id',
  )
  assert.ok(
    /\.eq\(\s*['"]property_id['"]\s*,\s*propertyId\s*\)/.test(block),
    'publication lookup must scope by property_id',
  )
})

test('source-scan: upsert row carries user_id (ownership inheritance)', () => {
  assert.ok(
    /user_id:\s*userId/.test(AVITO_STATS_SRC),
    'syncPropertyStats upsert must keep user_id: userId for ownership inheritance',
  )
})

// ─── 7. BL-205 extraction pins ───────────────────────────────────────────

test('BL-205: avito-stats.service.ts exports syncPropertyStats', () => {
  assert.ok(
    /export\s+async\s+function\s+syncPropertyStats\s*\(/.test(AVITO_STATS_SRC),
    'syncPropertyStats must be exported from avito-stats.service.ts',
  )
})

test('BL-205: avito-stats.service.ts exports StatsSummary + StatsDeps types', () => {
  assert.ok(
    /export\s+type\s+StatsSummary\s*=\s*\{/.test(AVITO_STATS_SRC),
    'StatsSummary type must be exported from avito-stats.service.ts',
  )
  assert.ok(
    /export\s+type\s+StatsDeps\s*=\s*\{/.test(AVITO_STATS_SRC),
    'StatsDeps type must be exported from avito-stats.service.ts',
  )
})

test('BL-205: StatsDeps exposes only requireActiveAccount + avitoFetch (no other OAuth surface)', () => {
  const declMatch = AVITO_STATS_SRC.match(/export\s+type\s+StatsDeps\s*=\s*\{[\s\S]*?\}/m)
  assert.ok(declMatch, 'StatsDeps must be a type alias declaration')
  const decl = declMatch![0]
  assert.ok(/requireActiveAccount\s*:/.test(decl), 'StatsDeps must declare requireActiveAccount')
  assert.ok(/avitoFetch\s*:/.test(decl), 'StatsDeps must declare avitoFetch')
  for (const banned of ['refreshAccessToken', 'fetchAvitoToken', 'getAccountByUserId', 'handleOAuthCallback', 'getOAuthConnectUrl']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(decl),
      `StatsDeps must NOT expose ${banned} — keep the dependency surface minimal`,
    )
  }
})

test('BL-205: avito-stats.service.ts imports supabase/text/numberOrZero/toArray from ./avito-shared', () => {
  assert.ok(
    /import\s*\{[^}]*supabase[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_STATS_SRC),
    'avito-stats.service.ts must import supabase from ./avito-shared',
  )
  for (const helper of ['text', 'numberOrZero', 'toArray']) {
    const re = new RegExp(`import\\s*\\{[^}]*\\b${helper}\\b[^}]*\\}\\s*from\\s*['"]\\.\\/avito-shared['"]`)
    assert.ok(re.test(AVITO_STATS_SRC), `avito-stats.service.ts must import ${helper} from ./avito-shared`)
  }
})

test('BL-205: avito.service.ts no longer defines syncPropertyStats body locally', () => {
  // The original body included the stats API endpoint string + the
  // StatsSummary type literal. Both must now be absent from the service
  // file (only present in the new module).
  assert.ok(
    !/['"`]\/stats\/v1\/accounts\/\$\{account\[['"]avito_user_id['"]\]\}\/items['"`]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the stats API endpoint string — body moved out',
  )
  assert.ok(
    !/type\s+StatsSummary\s*=\s*\{/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer declare the StatsSummary type — moved with the body',
  )
  assert.ok(
    !/onConflict:\s*['"]publication_id,stat_date['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the avito_item_stats_daily onConflict string',
  )
})

test('BL-205: avito.service.ts syncPropertyStats is a thin DI wrapper delegating to syncPropertyStatsImpl', () => {
  assert.ok(
    /import\s*\{[^}]*syncPropertyStats\s+as\s+syncPropertyStatsImpl[^}]*\}\s*from\s*['"]\.\/avito-stats\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import syncPropertyStats aliased as syncPropertyStatsImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+syncPropertyStats\s*\(\s*userId:\s*string\s*,\s*propertyId:\s*string\s*,\s*periodDays:\s*number\s*\)\s*\{[\s\S]*?return\s+syncPropertyStatsImpl\s*\(\s*userId\s*,\s*propertyId\s*,\s*periodDays\s*,\s*\{\s*requireActiveAccount\s*,\s*avitoFetch\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin syncPropertyStats(userId, propertyId, periodDays) wrapper that delegates with { requireActiveAccount, avitoFetch }',
  )
})

test('BL-210: avito barrel NOW re-exports syncPropertyStats (canonical public surface after avito.service.ts deletion)', () => {
  // BL-210 made services/avito/index.ts the canonical public path; the
  // DI wrapper lives in the barrel and is what controllers call.
  assert.ok(
    /export\s+async\s+function\s+syncPropertyStats\s*\(/.test(AVITO_BARREL_SRC),
    'barrel must export syncPropertyStats — public path is avitoService.syncPropertyStats(...) via services/avito',
  )
  assert.ok(
    /from\s*['"]\.\/avito-stats\.service['"]/.test(AVITO_BARREL_SRC),
    'barrel must import the impl from ./avito-stats.service',
  )
})

test('BL-210: wrappers + DI scaffolding now live in barrel; token bodies in dedicated module; avito.service.ts deleted', () => {
  // AVITO_SERVICE_SRC now reads services/avito/index.ts (the canonical
  // public surface after BL-210). All wrappers + the DI scaffolding
  // composition live there.
  for (const name of ['ingestIncomingMessage', 'getAccountStatus', 'disconnectAccount', 'getOAuthConnectUrl', 'handleOAuthCallback', 'syncPropertyStats']) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${name}\\b`)
    assert.ok(re.test(AVITO_SERVICE_SRC), `${name} wrapper must live in services/avito/index.ts after BL-210`)
  }
  // Token bodies live in avito-token.service.ts (BL-209) — never in
  // the barrel.
  for (const name of ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch']) {
    const re = new RegExp(`async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(!re.test(AVITO_SERVICE_SRC), `${name} must NOT be defined in services/avito/index.ts — lives in avito-token.service.ts`)
  }
})

test('BL-205: BL-201/BL-202/BL-203A/BL-203B/BL-204 surfaces still in their respective modules', () => {
  const xmlSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-xml.utils.ts'), 'utf8')
  const feedSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'), 'utf8')
  const mapperSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.mapper.ts'), 'utf8')
  const importSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.service.ts'), 'utf8')
  const pubsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-publications.service.ts'), 'utf8')
  assert.ok(/export\s+function\s+escapeXml\b/.test(xmlSrc), 'BL-201 escapeXml still in avito-xml.utils.ts')
  assert.ok(/export\s+async\s+function\s+buildFeedXml\b/.test(feedSrc), 'BL-202 buildFeedXml still in avito-feed.service.ts')
  assert.ok(/export\s+function\s+normalizeAvitoItem\b/.test(mapperSrc), 'BL-203A normalizeAvitoItem still in avito-import.mapper.ts')
  assert.ok(/export\s+async\s+function\s+importItems\b/.test(importSrc), 'BL-203B importItems still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+upsertPublication\b/.test(importSrc), 'BL-203B upsertPublication still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+publishProperty\b/.test(pubsSrc), 'BL-204 publishProperty still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+syncPropertyPrice\b/.test(pubsSrc), 'BL-204 syncPropertyPrice still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+getPropertyPublication\b/.test(pubsSrc), 'BL-204 getPropertyPublication still in avito-publications.service.ts')
})

test('source-stability: no token-at-rest encryption code in avito-stats.service.ts', () => {
  for (const banned of ['createCipheriv', 'createDecipheriv', 'scryptSync', 'encryptToken', 'decryptToken', 'tokenCipher', 'AVITO_TOKEN_ENCRYPT']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(AVITO_STATS_SRC),
      `avito-stats.service.ts must not contain token encryption helper ${banned}`,
    )
  }
})

test('source-stability: no Redis / Arq / queue client introduced in avito-stats.service.ts', () => {
  for (const lib of ['bullmq', 'ioredis', 'redis', 'arq', 'kafkajs', 'amqplib', '@nestjs/bull']) {
    const re = new RegExp(`from\\s+['"]${lib.replace(/[\\^$.*+?()|[\]{}]/g, '\\$&')}['"]`)
    assert.ok(
      !re.test(AVITO_STATS_SRC),
      `avito-stats.service.ts must not import queue/Redis client ${lib}`,
    )
  }
})
