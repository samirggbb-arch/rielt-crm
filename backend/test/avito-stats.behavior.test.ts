import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito stats helpers + sync call shape.
//
// `syncPropertyStats` is async + DB- and HTTP-bound, so live behaviour can't
// be exercised. Instead we:
//   - mirror the four pure helpers (text, numberOrZero, toIsoOrNow, toArray)
//     used across the function body, and exercise their edge cases;
//   - source-scan-pin the Avito API endpoint URL template, the POST body
//     shape, the StatsSummary key set, the upsert key (`onConflict:
//     publication_id,stat_date`), and the post-sync publication update.
//
// Source: backend/src/services/avito.service.ts (lines 667-735)
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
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

// ─── 5. syncPropertyStats — Avito API call + persistence shape pins ─────

test('source-scan: Avito stats endpoint URL template `/stats/v1/accounts/${account.avito_user_id}/items` preserved', () => {
  assert.ok(
    /['"`]\/stats\/v1\/accounts\/\$\{account\[['"]avito_user_id['"]\]\}\/items['"`]/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must POST to /stats/v1/accounts/${account[avito_user_id]}/items',
  )
})

test('source-scan: POST body shape `{ item_ids: [externalItemId], period: periodDays }` preserved', () => {
  assert.ok(
    /JSON\.stringify\(\s*\{\s*item_ids:\s*\[\s*externalItemId\s*\]\s*,\s*period:\s*periodDays\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats body must remain JSON.stringify({ item_ids: [externalItemId], period: periodDays })',
  )
})

test('source-scan: response sources merged from result/items/data.items via toArray', () => {
  // The three Avito response shapes are merged: response.result,
  // response.items, response.data?.items. Pin each spread expression
  // directly against the full file source (block-extraction would trip
  // on nested `]` characters inside the literal).
  assert.ok(
    /\.\.\.toArray\(response\[['"]result['"]\]\)/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must spread `...toArray(response["result"])`',
  )
  assert.ok(
    /\.\.\.toArray\(response\[['"]items['"]\]\)/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must spread `...toArray(response["items"])`',
  )
  assert.ok(
    /\.\.\.toArray\(\(response\[['"]data['"]\][\s\S]*?\?\.\[['"]items['"]\]\)/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must spread `...toArray(response.data?.items)` (nested path)',
  )
})

test('source-scan: stat picked = items.find(matching externalItemId) || items[0] || {} (3-step fallback)', () => {
  assert.ok(
    /statsItems\.find\(\(item\)\s*=>\s*text\(item\[['"]item_id['"]\]\)\s*===\s*externalItemId\)\s*\|\|\s*statsItems\[0\]\s*\|\|\s*\{\}/.test(AVITO_SERVICE_SRC),
    'stat must be picked via `statsItems.find(item.item_id === externalItemId) || statsItems[0] || {}` chain',
  )
})

test('source-scan: StatsSummary literal type defines all 7 keys (periodDays, views, contacts, favorites, messages, calls, spend)', () => {
  // Pin the StatsSummary `type` literal declaration directly. This is
  // the schema the downstream upsert + return value mirror.
  for (const key of ['periodDays', 'views', 'contacts', 'favorites', 'messages', 'calls', 'spend']) {
    assert.ok(
      new RegExp(`\\b${key}:\\s*number`).test(AVITO_SERVICE_SRC),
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
    assert.ok(re.test(AVITO_SERVICE_SRC), `summary literal must include "${key}"`)
  }
})

test('source-scan: each stats field wrapped in numberOrZero(stat[key]) (no raw passthrough)', () => {
  // Defensive: stats fields must coerce missing/NaN to 0. Pin each
  // wrapper call so a future agent can't silently drop one.
  for (const key of ['views', 'contacts', 'favorites', 'messages', 'calls', 'spend']) {
    assert.ok(
      new RegExp(`numberOrZero\\(\\(stat\\s+as\\s+Record<string,\\s+unknown>\\)\\[['"]${key}['"]\\]\\)`).test(AVITO_SERVICE_SRC),
      `summary.${key} must be wrapped in numberOrZero(stat[...]) — defensive contract`,
    )
  }
})

test('source-scan: upsert table `avito_item_stats_daily` with onConflict `publication_id,stat_date`', () => {
  assert.ok(
    /\.from\(\s*['"]avito_item_stats_daily['"]\s*\)\s*\.upsert/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must upsert into avito_item_stats_daily',
  )
  assert.ok(
    /onConflict:\s*['"]publication_id,stat_date['"]/.test(AVITO_SERVICE_SRC),
    'upsert conflict key must remain `publication_id,stat_date` (one row per publication per day)',
  )
})

test('source-scan: upsert row carries `raw_payload: stat` for debugging', () => {
  assert.ok(
    /raw_payload:\s*stat/.test(AVITO_SERVICE_SRC),
    'upsert row must include `raw_payload: stat` — debug surface',
  )
})

test('source-scan: post-stats publication update sets last_stats_sync_at + clears last_error', () => {
  assert.ok(
    /\.update\(\s*\{\s*last_stats_sync_at:\s*new Date\(\)\.toISOString\(\)\s*,\s*last_error:\s*null\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must update publication { last_stats_sync_at: now, last_error: null }',
  )
})

test('source-scan: AVITO_PUBLICATION_NOT_FOUND thrown twice — for missing row AND for null external_item_id', () => {
  // Two distinct throw sites both emit AVITO_PUBLICATION_NOT_FOUND.
  // Pin so a future agent who tries to introduce a new code surfaces.
  const throws = AVITO_SERVICE_SRC.match(/throw\s+new\s+Error\(\s*['"]AVITO_PUBLICATION_NOT_FOUND['"]\s*\)/g) ?? []
  assert.ok(
    throws.length >= 2,
    `syncPropertyStats must throw AVITO_PUBLICATION_NOT_FOUND in ≥2 places (missing row + null external_item_id); got ${throws.length}`,
  )
})

test('source-scan: stat_date uses today via `new Date().toISOString().slice(0, 10)` (YYYY-MM-DD)', () => {
  assert.ok(
    /new Date\(\)\.toISOString\(\)\.slice\(0,\s*10\)/.test(AVITO_SERVICE_SRC),
    'stat_date must use new Date().toISOString().slice(0, 10) — YYYY-MM-DD literal pinned',
  )
})

// ─── 6. user_id ownership scoping on publication lookup ─────────────────

test('source-scan: publication lookup scoped by user_id AND property_id', () => {
  // BL-188 carry-over but worth pinning explicitly for syncPropertyStats.
  const block = AVITO_SERVICE_SRC.match(/syncPropertyStats[\s\S]*?\.from\(\s*['"]avito_publications['"]\s*\)[\s\S]*?\.maybeSingle\(\)/)?.[0] ?? ''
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
    /user_id:\s*userId/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats upsert must keep user_id: userId for ownership inheritance',
  )
})
