import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-PUBLICATIONS-EXTRACT-1 / BL-204 — Avito publication functions safety
// net.
//
// publishProperty + syncPropertyPrice + getPropertyPublication moved from
// avito.service.ts to services/avito/avito-publications.service.ts. The
// three controller endpoints (POST /properties/:propertyId/publish,
// POST /properties/:propertyId/sync-price,
// GET /properties/:propertyId/publication) still resolve through
// avitoService.<name>(...) — preserved by 3-line wrappers in avito.service.ts
// that inject { requireActiveAccount, avitoFetch } via the same DI factory
// pattern introduced by BL-203B for importItems.
//
// Wire-format / Avito-API / Supabase-write behaviour is already covered by:
//   - avito-controller.behavior.test.ts (status-code mapping + 500 texts)
//   - avito.contract.test.ts (user-scoped Supabase sliding-window)
//
// This file adds source-scan pins on the extracted module so future
// agents cannot drift the API endpoints, payload shapes, or ownership
// scoping during a refactor.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)
const AVITO_PUBLICATIONS_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-publications.service.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)

// ─── 1. Module shape ─────────────────────────────────────────────────────

test('BL-204: avito-publications.service.ts exports publishProperty + syncPropertyPrice + getPropertyPublication', () => {
  for (const name of ['publishProperty', 'syncPropertyPrice', 'getPropertyPublication']) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(
      re.test(AVITO_PUBLICATIONS_SRC),
      `avito-publications.service.ts must export ${name}`,
    )
  }
})

test('BL-204: avito-publications.service.ts imports upsertPublication from ./avito-import.service (BL-203B carry)', () => {
  assert.ok(
    /import\s*\{[^}]*upsertPublication[^}]*\}\s*from\s*['"]\.\/avito-import\.service['"]/.test(AVITO_PUBLICATIONS_SRC),
    'avito-publications.service.ts must re-use BL-203B upsertPublication via direct import',
  )
})

test('BL-204: avito-publications.service.ts imports supabase + text from ./avito-shared (BL-203B carry)', () => {
  assert.ok(
    /import\s*\{[^}]*supabase[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_PUBLICATIONS_SRC),
    'avito-publications.service.ts must import supabase from ./avito-shared',
  )
  assert.ok(
    /import\s*\{[^}]*\btext\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_PUBLICATIONS_SRC),
    'avito-publications.service.ts must import text from ./avito-shared',
  )
})

test('BL-204: PublicationsDeps type exposes only requireActiveAccount + avitoFetch (no other OAuth surface)', () => {
  const declMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+type\s+PublicationsDeps\s*=\s*\{[\s\S]*?\}/m)
  assert.ok(declMatch, 'avito-publications.service.ts must export a PublicationsDeps type alias')
  const decl = declMatch![0]
  assert.ok(/requireActiveAccount\s*:/.test(decl), 'PublicationsDeps must declare requireActiveAccount')
  assert.ok(/avitoFetch\s*:/.test(decl), 'PublicationsDeps must declare avitoFetch')
  for (const banned of ['refreshAccessToken', 'fetchAvitoToken', 'getAccountByUserId', 'handleOAuthCallback', 'getOAuthConnectUrl']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(decl),
      `PublicationsDeps must NOT expose ${banned} — keep the dependency surface minimal`,
    )
  }
})

// ─── 2. Compatibility wrappers in avito.service.ts ───────────────────────

test('BL-204: avito.service.ts publishProperty is a thin DI wrapper delegating to publishPropertyImpl', () => {
  assert.ok(
    /import\s*\{[^}]*publishProperty\s+as\s+publishPropertyImpl[^}]*\}\s*from\s*['"]\.\/avito\/avito-publications\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import publishProperty aliased as publishPropertyImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+publishProperty\s*\(\s*userId:\s*string\s*,\s*propertyId:\s*string\s*,\s*apiBaseUrl:\s*string\s*\)\s*\{[\s\S]*?return\s+publishPropertyImpl\s*\(\s*userId\s*,\s*propertyId\s*,\s*apiBaseUrl\s*,\s*\{\s*requireActiveAccount\s*,\s*avitoFetch\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin publishProperty(userId, propertyId, apiBaseUrl) wrapper that delegates with { requireActiveAccount, avitoFetch }',
  )
})

test('BL-204: avito.service.ts syncPropertyPrice is a thin DI wrapper delegating to syncPropertyPriceImpl', () => {
  assert.ok(
    /import\s*\{[^}]*syncPropertyPrice\s+as\s+syncPropertyPriceImpl[^}]*\}\s*from\s*['"]\.\/avito\/avito-publications\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import syncPropertyPrice aliased as syncPropertyPriceImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+syncPropertyPrice\s*\(\s*userId:\s*string\s*,\s*propertyId:\s*string\s*\)\s*\{[\s\S]*?return\s+syncPropertyPriceImpl\s*\(\s*userId\s*,\s*propertyId\s*,\s*\{\s*requireActiveAccount\s*,\s*avitoFetch\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin syncPropertyPrice(userId, propertyId) wrapper that delegates with { requireActiveAccount, avitoFetch }',
  )
})

test('BL-204: avito.service.ts getPropertyPublication is a thin passthrough wrapper (no DI needed)', () => {
  assert.ok(
    /import\s*\{[^}]*getPropertyPublication\s+as\s+getPropertyPublicationImpl[^}]*\}\s*from\s*['"]\.\/avito\/avito-publications\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import getPropertyPublication aliased as getPropertyPublicationImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+getPropertyPublication\s*\(\s*userId:\s*string\s*,\s*propertyId:\s*string\s*\)\s*\{[\s\S]*?return\s+getPropertyPublicationImpl\s*\(\s*userId\s*,\s*propertyId\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin getPropertyPublication(userId, propertyId) passthrough wrapper',
  )
})

test('BL-204: avito.service.ts no longer defines publishProperty/syncPropertyPrice/getPropertyPublication BODIES', () => {
  // Each wrapper is exactly one return-line; pin that the original
  // bodies are GONE by searching for body-only fragments.
  // publishProperty original body interpolated the feed URL — that
  // string must now only live in avito-publications.service.ts.
  assert.ok(
    !/\/api\/avito\/feed\/\$\{[^}]+\['feed_token'\]\}/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the feed URL template — publishProperty body moved out',
  )
  // syncPropertyPrice body interpolated the update_price endpoint.
  assert.ok(
    !/\/core\/v1\/items\/\$\{externalItemId\}\/update_price/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the update_price endpoint string — syncPropertyPrice body moved out',
  )
  // getPropertyPublication body called `.select('*')` on avito_publications.
  // The wrapper has no Supabase calls; pin one of its private internals
  // to be absent now.
  assert.ok(
    !/\.from\(\s*['"]avito_publications['"]\s*\)\s*\.select\(\s*['"]\*['"]\s*\)\s*\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)\s*\.eq\(\s*['"]property_id['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the getPropertyPublication SELECT — body moved out',
  )
})

// ─── 3. publishProperty behaviour pins ───────────────────────────────────

test('BL-204: publishProperty uses /autoload/v1/accounts/${avito_user_id}/upload endpoint (unchanged)', () => {
  assert.ok(
    /\/autoload\/v1\/accounts\/\$\{[^}]+\['avito_user_id'\]\}\/upload/.test(AVITO_PUBLICATIONS_SRC),
    'publishProperty must keep the autoload upload endpoint template',
  )
})

test('BL-204: publishProperty feed URL template `${apiBaseUrl}/api/avito/feed/${feed_token}.xml` preserved', () => {
  assert.ok(
    /\/api\/avito\/feed\/\$\{[^}]+\['feed_token'\]\}\.xml/.test(AVITO_PUBLICATIONS_SRC),
    'publishProperty must keep the feed URL template byte-for-byte',
  )
})

test('publishProperty: NOT_FOUND throw when property select fails', () => {
  const fnMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+async\s+function\s+publishProperty[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  assert.ok(fnMatch, 'publishProperty body must be locatable')
  assert.ok(
    /if\s*\(\s*error\s*\|\|\s*!property\s*\)\s*throw\s+new\s+Error\(\s*['"]NOT_FOUND['"]\s*\)/.test(fnMatch![0]),
    'publishProperty must throw NOT_FOUND when properties select fails — controller maps to 404',
  )
})

test('publishProperty: catch sets syncStatus="failed" + lastError; success sets syncStatus="published"', () => {
  assert.ok(/syncStatus\s*=\s*['"]published['"]/.test(AVITO_PUBLICATIONS_SRC), 'success branch sets syncStatus="published"')
  assert.ok(/syncStatus\s*=\s*['"]failed['"]/.test(AVITO_PUBLICATIONS_SRC), 'catch branch sets syncStatus="failed"')
  assert.ok(
    /lastError\s*=\s*err\s+instanceof\s+Error\s*\?\s*err\.message\s*:\s*['"]AVITO_UPLOAD_FAILED['"]/.test(AVITO_PUBLICATIONS_SRC),
    'lastError must fall back to AVITO_UPLOAD_FAILED literal',
  )
})

test('publishProperty: upsertPublication call shape — 7 fields + publishedAt conditional on syncStatus="published"', () => {
  const fnMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+async\s+function\s+publishProperty[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  const body = fnMatch![0]
  for (const field of ['userId', 'propertyId', 'accountId', 'syncStatus', 'lastError', 'setLastSyncAt', 'publishedAt']) {
    assert.ok(new RegExp(`\\b${field}\\b`).test(body), `publishProperty upsertPublication call must include ${field}`)
  }
  assert.ok(
    /publishedAt:\s*syncStatus\s*===\s*['"]published['"]\s*\?\s*new\s+Date\(\)\.toISOString\(\)\s*:\s*null/.test(body),
    'publishedAt must be ISO-now when syncStatus==="published" else null',
  )
})

test('publishProperty: return shape { publicationId, syncStatus, feedUrl, lastError }', () => {
  assert.ok(
    /return\s*\{\s*publicationId:\s*publication\[\s*['"]id['"]\s*\]\s*,\s*syncStatus\s*,\s*feedUrl\s*,\s*lastError\s*\}/.test(AVITO_PUBLICATIONS_SRC),
    'publishProperty must return exactly { publicationId, syncStatus, feedUrl, lastError }',
  )
})

// ─── 4. syncPropertyPrice behaviour pins ─────────────────────────────────

test('BL-204: syncPropertyPrice uses /core/v1/items/${externalItemId}/update_price endpoint (unchanged)', () => {
  assert.ok(
    /\/core\/v1\/items\/\$\{externalItemId\}\/update_price/.test(AVITO_PUBLICATIONS_SRC),
    'syncPropertyPrice must keep the update_price endpoint template',
  )
})

test('syncPropertyPrice: lookup keyed on (user_id, property_id) with joined properties(price)', () => {
  assert.ok(
    /\.from\(\s*['"]avito_publications['"]\s*\)\s*\.select\(\s*['"]id,\s*external_item_id,\s*properties\(price\)['"]\s*\)/.test(AVITO_PUBLICATIONS_SRC),
    'syncPropertyPrice lookup must select id + external_item_id + joined properties(price)',
  )
})

test('syncPropertyPrice: AVITO_PUBLICATION_NOT_FOUND throw on missing publication OR null externalItemId', () => {
  const fnMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+async\s+function\s+syncPropertyPrice[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  const body = fnMatch![0]
  const throws = [...body.matchAll(/throw\s+new\s+Error\(\s*['"]AVITO_PUBLICATION_NOT_FOUND['"]\s*\)/g)]
  assert.equal(throws.length, 2, 'syncPropertyPrice must throw AVITO_PUBLICATION_NOT_FOUND in exactly 2 places (missing row, null externalItemId)')
})

test('syncPropertyPrice: post-call avito_publications update shape `{ last_price_sync_at, last_error: null, sync_status: "published" }`', () => {
  assert.ok(
    /\.update\(\s*\{\s*last_price_sync_at:\s*new\s+Date\(\)\.toISOString\(\)\s*,\s*last_error:\s*null\s*,\s*sync_status:\s*['"]published['"]\s*\}\s*\)/.test(AVITO_PUBLICATIONS_SRC),
    'syncPropertyPrice must update { last_price_sync_at: now, last_error: null, sync_status: "published" }',
  )
})

test('syncPropertyPrice: return shape { success: true }', () => {
  assert.ok(
    /return\s*\{\s*success:\s*true\s*\}/.test(AVITO_PUBLICATIONS_SRC),
    'syncPropertyPrice must return exactly { success: true }',
  )
})

// ─── 5. getPropertyPublication behaviour pins ────────────────────────────

test('getPropertyPublication: avito_publications.select("*").eq(user_id+property_id).maybeSingle()', () => {
  const fnMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+async\s+function\s+getPropertyPublication[\s\S]*$/)
  assert.ok(fnMatch, 'getPropertyPublication body must be locatable')
  const body = fnMatch![0]
  assert.ok(/\.from\(\s*['"]avito_publications['"]\s*\)/.test(body), 'must query avito_publications')
  assert.ok(/\.select\(\s*['"]\*['"]\s*\)/.test(body), 'must select(*)')
  assert.ok(/\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(body), 'must filter by user_id=userId')
  assert.ok(/\.eq\(\s*['"]property_id['"]\s*,\s*propertyId\s*\)/.test(body), 'must filter by property_id=propertyId')
  assert.ok(/\.maybeSingle\(\)/.test(body), 'must use maybeSingle()')
})

test('getPropertyPublication: no DI deps parameter (no OAuth coupling)', () => {
  const sigMatch = AVITO_PUBLICATIONS_SRC.match(/export\s+async\s+function\s+getPropertyPublication\s*\(([^)]*)\)/)
  assert.ok(sigMatch, 'getPropertyPublication signature must be locatable')
  const params = sigMatch![1]
  assert.ok(!/deps/.test(params), 'getPropertyPublication must NOT accept a deps parameter — no OAuth coupling')
})

// ─── 6. Barrel + source-stability carry-overs ────────────────────────────

test('BL-204: avito barrel does NOT yet re-export publication functions (consistent with importItems pattern)', () => {
  // The DI wrappers live in avito.service.ts; the barrel stays focused
  // on pure leaf-like surfaces (escapeXml + buildFeedXml + 4 mappers).
  for (const name of ['publishProperty', 'syncPropertyPrice', 'getPropertyPublication']) {
    assert.ok(
      !new RegExp(`\\b${name}\\b`).test(AVITO_BARREL_SRC),
      `barrel must NOT re-export ${name} — public path is avitoService.<name>(...)`,
    )
  }
  assert.ok(
    !/from\s*['"]\.\/avito-publications\.service['"]/.test(AVITO_BARREL_SRC),
    'barrel must NOT reference ./avito-publications.service after BL-204',
  )
})

test('BL-204: BL-201/BL-202/BL-203A/BL-203B surfaces still in their respective modules', () => {
  const xmlSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-xml.utils.ts'), 'utf8')
  const feedSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'), 'utf8')
  const mapperSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.mapper.ts'), 'utf8')
  const importSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.service.ts'), 'utf8')
  assert.ok(/export\s+function\s+escapeXml\b/.test(xmlSrc), 'BL-201 escapeXml still in avito-xml.utils.ts')
  assert.ok(/export\s+async\s+function\s+buildFeedXml\b/.test(feedSrc), 'BL-202 buildFeedXml still in avito-feed.service.ts')
  assert.ok(/export\s+function\s+normalizeAvitoItem\b/.test(mapperSrc), 'BL-203A normalizeAvitoItem still in avito-import.mapper.ts')
  assert.ok(/export\s+async\s+function\s+importItems\b/.test(importSrc), 'BL-203B importItems still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+upsertPublication\b/.test(importSrc), 'BL-203B upsertPublication still in avito-import.service.ts')
})

test('BL-204: syncPropertyStats remains in avito.service.ts (not yet extracted)', () => {
  assert.ok(
    /export\s+async\s+function\s+syncPropertyStats\b/.test(AVITO_SERVICE_SRC),
    'syncPropertyStats must remain in avito.service.ts — stats extraction is a separate future block',
  )
})

test('BL-204: ingestIncomingMessage + getAccountStatus + disconnectAccount + OAuth/token surfaces remain in avito.service.ts', () => {
  for (const name of [
    'ingestIncomingMessage',
    'getAccountStatus',
    'disconnectAccount',
    'getOAuthConnectUrl',
    'handleOAuthCallback',
    'fetchAvitoToken',
    'refreshAccessToken',
    'avitoFetch',
  ]) {
    const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`)
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `${name} must remain in avito.service.ts — BL-204 must not extend beyond publications`,
    )
  }
})

test('source-stability: no avito-token / avito-oauth / avito-account files yet (BL-205 added stats; BL-206 added messages)', () => {
  // BL-206 introduced avito-messages.service.ts intentionally; the next
  // three extractions (account / OAuth / token) are still gated on
  // owner approval.
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  const actual = fs.readdirSync(dir)
  for (const entry of actual) {
    assert.ok(
      !/avito-(token|oauth|account)\b/i.test(entry),
      `services/avito/${entry} hints at an extraction not yet approved`,
    )
  }
})

test('source-stability: no token-at-rest encryption code in avito-publications.service.ts', () => {
  for (const banned of ['createCipheriv', 'createDecipheriv', 'scryptSync', 'encryptToken', 'decryptToken', 'tokenCipher', 'AVITO_TOKEN_ENCRYPT']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(AVITO_PUBLICATIONS_SRC),
      `avito-publications.service.ts must not contain token encryption helper ${banned}`,
    )
  }
})

test('source-stability: no Redis / Arq / queue client introduced in avito-publications.service.ts', () => {
  for (const lib of ['bullmq', 'ioredis', 'redis', 'arq', 'kafkajs', 'amqplib', '@nestjs/bull']) {
    const re = new RegExp(`from\\s+['"]${lib.replace(/[\\^$.*+?()|[\]{}]/g, '\\$&')}['"]`)
    assert.ok(
      !re.test(AVITO_PUBLICATIONS_SRC),
      `avito-publications.service.ts must not import queue/Redis client ${lib}`,
    )
  }
})
