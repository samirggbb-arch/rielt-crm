import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito XML escaping behaviour + source-stability
// guards.
//
// **Updated by AVITO-XML-EXTRACT-1 / BL-201** — `escapeXml` was moved from
// `avito.service.ts` to `backend/src/services/avito/avito-xml.utils.ts` (the
// first real Avito extraction). `avito.service.ts` now imports the helper
// from `./avito/avito-xml.utils`. Behaviour pins (5-replace chain, ordering,
// non-idempotency) are unchanged — only the source-scan target moves.
//
// Section 2 holds the source-stability guards declared in BL-196 (planning):
//   - avito.service.ts still owns every export (split has NOT progressed
//     beyond the XML helper);
//   - `services/avito/` directory exists but contains ONLY the two BL-201
//     files (avito-xml.utils.ts + index.ts) — no other extractions have
//     started;
//   - no token-at-rest encryption code introduced;
//   - no Redis/Arq/queue client introduced;
//   - no new Prisma migration / dependency added by this block.
//
// Source: backend/src/services/avito/avito-xml.utils.ts (helper) +
//         backend/src/services/avito.service.ts (caller).
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)
const AVITO_XML_UTILS_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-xml.utils.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)

// ─── 1. escapeXml mirror ─────────────────────────────────────────────────

/** Mirror of `escapeXml` from services/avito/avito-xml.utils.ts. Byte-for-byte equal. */
function mirrorEscapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

test('escapeXml: amp → &amp; (must come first — chained replacements order matters)', () => {
  assert.equal(mirrorEscapeXml('&'), '&amp;')
  // If `&` were not replaced first, `<` → `&lt;` would later become
  // `&amp;lt;`. The chained order in the source places amp first.
  assert.equal(mirrorEscapeXml('<&>'), '&lt;&amp;&gt;')
})

test('escapeXml: lt → &lt;', () => {
  assert.equal(mirrorEscapeXml('<'), '&lt;')
})

test('escapeXml: gt → &gt;', () => {
  assert.equal(mirrorEscapeXml('>'), '&gt;')
})

test('escapeXml: double quote → &quot;', () => {
  assert.equal(mirrorEscapeXml('"'), '&quot;')
})

test('escapeXml: apostrophe → &apos;', () => {
  assert.equal(mirrorEscapeXml("'"), '&apos;')
})

test('escapeXml: mixed content escapes all five entities in one pass', () => {
  assert.equal(
    mirrorEscapeXml('Adam & Eve <said> "hi" \'world\''),
    'Adam &amp; Eve &lt;said&gt; &quot;hi&quot; &apos;world&apos;',
  )
})

test('escapeXml: empty string → empty string', () => {
  assert.equal(mirrorEscapeXml(''), '')
})

test('escapeXml: plain ASCII with no special chars passes through', () => {
  assert.equal(mirrorEscapeXml('Hello world 42'), 'Hello world 42')
})

test('escapeXml: Cyrillic + apostrophe (typical Avito address) escapes only the apostrophe', () => {
  assert.equal(
    mirrorEscapeXml("ул. Тверская д. 1, кв. O'Hare"),
    "ул. Тверская д. 1, кв. O&apos;Hare",
  )
})

test('escapeXml: repeated entity occurrences all get escaped (no early-out)', () => {
  assert.equal(mirrorEscapeXml('&&&'), '&amp;&amp;&amp;')
  assert.equal(mirrorEscapeXml('<<<'), '&lt;&lt;&lt;')
})

test('escapeXml: idempotency boundary — running it twice double-escapes the amp from the first pass', () => {
  // This is intentional / documented: escapeXml is NOT idempotent. The
  // caller in buildFeedXml only ever escapes once. Pin the behaviour so
  // we notice if someone accidentally adds an "already escaped" guard.
  const once = mirrorEscapeXml('<a>')
  assert.equal(once, '&lt;a&gt;')
  assert.equal(mirrorEscapeXml(once), '&amp;lt;a&amp;gt;')
})

test('escapeXml mirror stays locked to the source via the 5 .replace() chain', () => {
  // Pin the literal 5-replace chain shape so a future agent who tries to
  // simplify the helper (e.g. with a single regex / lookup table) must
  // also update the mirror in this file. The avito.contract.test.ts
  // pins each replace individually; this test pins that they appear in
  // sequence inside the function body.
  //
  // BL-201: helper body now lives in avito-xml.utils.ts. Locked to that
  // file. avito.service.ts no longer defines escapeXml locally — pinned
  // in section 2 below.
  const escapeBlock = AVITO_XML_UTILS_SRC.match(/function\s+escapeXml\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(escapeBlock.length > 0, 'escapeXml function body not found in avito-xml.utils.ts')
  for (const re of [
    /\.replace\(\/&\/g,\s*['"]&amp;['"]\)/,
    /\.replace\(\/<\/g,\s*['"]&lt;['"]\)/,
    /\.replace\(\/>\/g,\s*['"]&gt;['"]\)/,
    /\.replace\(\/"\/g,\s*['"]&quot;['"]\)/,
    /\.replace\(\/'\/g,\s*['"]&apos;['"]\)/,
  ]) {
    assert.ok(
      re.test(escapeBlock),
      `escapeXml body in avito-xml.utils.ts must keep replacement ${re}`,
    )
  }
})

test('escapeXml is exported from avito-xml.utils.ts (callers can import it)', () => {
  assert.ok(
    /export\s+function\s+escapeXml\s*\(/.test(AVITO_XML_UTILS_SRC),
    'escapeXml must be exported by avito-xml.utils.ts',
  )
})

test('avito/index.ts barrel re-exports escapeXml (BL-201), buildFeedXml (BL-202), and 4 mapper helpers (BL-203A)', () => {
  assert.ok(
    /export\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito-xml\.utils['"]/.test(AVITO_BARREL_SRC),
    'avito barrel must keep re-export of escapeXml from ./avito-xml.utils',
  )
  assert.ok(
    /export\s*\{\s*buildFeedXml\s*\}\s*from\s*['"]\.\/avito-feed\.service['"]/.test(AVITO_BARREL_SRC),
    'avito barrel must keep re-export of buildFeedXml from ./avito-feed.service',
  )
  assert.ok(
    /from\s*['"]\.\/avito-import\.mapper['"]/.test(AVITO_BARREL_SRC),
    'avito barrel must add re-export from ./avito-import.mapper (BL-203A)',
  )
  for (const name of ['propertyTypeFromAvito', 'listingCategoryFromAvito', 'collectImageUrls', 'normalizeAvitoItem']) {
    assert.ok(new RegExp(`\\b${name}\\b`).test(AVITO_BARREL_SRC), `barrel must re-export ${name} (BL-203A)`)
  }
  // BL-203B+ surfaces must not yet appear.
  for (const banned of ['importItems', 'syncPropertyStats', 'syncPropertyPrice', 'ingestIncomingMessage', 'publishProperty', 'getPropertyPublication', 'getOAuthConnectUrl', 'handleOAuthCallback', 'fetchAvitoToken', 'refreshAccessToken', 'avitoFetch', './avito-import.service', './avito-stats', './avito-messages', './avito-oauth', './avito-token', './avito-publications']) {
    assert.ok(
      !new RegExp(banned.replace(/[.\\/]/g, '\\$&')).test(AVITO_BARREL_SRC),
      `avito barrel must not yet reference ${banned} — only XML + feed + import-mapper extracted (BL-201/202/203A)`,
    )
  }
})

test('avito.service.ts no longer defines escapeXml locally (BL-201 moved it)', () => {
  // Negative pin: the function definition must be GONE from
  // avito.service.ts. A regression here would mean two copies of the
  // helper diverge.
  assert.ok(
    !/function\s+escapeXml\s*\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must NOT redefine escapeXml — BL-201 moved it to ./avito/avito-xml.utils',
  )
})

test('escapeXml caller path: after BL-202 the only direct consumer is avito-feed.service.ts (avito.service.ts no longer needs it)', () => {
  // BL-202 moved buildFeedXml out, so avito.service.ts no longer
  // interpolates escapeXml. The new consumer is avito-feed.service.ts.
  const feedSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'),
    'utf8',
  )
  assert.ok(
    /import\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito-xml\.utils['"]/.test(feedSrc),
    'avito-feed.service.ts must import escapeXml from the BL-201 utils module',
  )
  // avito.service.ts no longer uses escapeXml directly.
  assert.ok(
    !/\bescapeXml\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer call escapeXml directly after BL-202 (buildFeedXml moved)',
  )
})

// ─── 2. Source-stability guards (BL-197 / lock the BL-196 plan) ──────────

test('source-stability: avito.service.ts is still the dominant source file (only the XML helper has moved out)', () => {
  // BL-201 moved escapeXml (~8 LOC) out. Everything else — OAuth, token,
  // refresh, account, publications, import, feed, stats, messages —
  // still lives in avito.service.ts. The file must still have an 800+
  // LOC body until the next extraction block lands.
  const exists = fs.existsSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'))
  assert.ok(exists, 'avito.service.ts must continue to exist as the compatibility surface')
  const stats = fs.statSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'))
  assert.ok(stats.size > 10_000, `avito.service.ts must remain the original 800+ LOC body until the next split block, got ${stats.size} bytes`)
})

test('source-stability: services/avito/ directory contains ONLY BL-201..BL-206 files (no other extractions started)', () => {
  // After BL-206 the directory holds nine files:
  //   - avito-xml.utils.ts (BL-201, escapeXml)
  //   - avito-feed.service.ts (BL-202, buildFeedXml + getAccountByFeedToken)
  //   - avito-import.mapper.ts (BL-203A, 4 pure mapper helpers)
  //   - avito-import.service.ts (BL-203B, importItems + upsertPublication + private replacePropertyPhotos)
  //   - avito-shared.ts (BL-203B, 5 shared helpers — supabase/text/numberOrZero/toIsoOrNow/toArray)
  //   - avito-publications.service.ts (BL-204, publishProperty + syncPropertyPrice + getPropertyPublication)
  //   - avito-stats.service.ts (BL-205, syncPropertyStats + StatsSummary + StatsDeps types)
  //   - avito-messages.service.ts (BL-206, ingestIncomingMessage + private findOrCreate + AvitoIncomingMessageInput type)
  //   - index.ts (barrel)
  // Any other file (e.g. avito-token.ts, avito-oauth.ts, avito-account.ts)
  // would mean a subsequent extraction block started silently — that
  // requires owner approval.
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(fs.existsSync(dir), 'services/avito/ must exist after BL-206')
  const allowed = new Set([
    'avito-xml.utils.ts',
    'avito-feed.service.ts',
    'avito-import.mapper.ts',
    'avito-import.service.ts',
    'avito-shared.ts',
    'avito-publications.service.ts',
    'avito-stats.service.ts',
    'avito-messages.service.ts',
    'index.ts',
  ])
  const actual = fs.readdirSync(dir)
  for (const entry of actual) {
    assert.ok(
      allowed.has(entry),
      `services/avito/ must contain only [${[...allowed].join(', ')}] after BL-206; found unexpected entry "${entry}" — extraction beyond messages requires owner approval`,
    )
  }
  for (const required of ['avito-xml.utils.ts', 'avito-feed.service.ts', 'avito-import.mapper.ts', 'avito-import.service.ts', 'avito-shared.ts', 'avito-publications.service.ts', 'avito-stats.service.ts', 'avito-messages.service.ts', 'index.ts']) {
    assert.ok(actual.includes(required), `services/avito/${required} must exist after BL-206`)
  }
})

test('source-stability: avito.service.ts still owns the OAuth/token/stats/messages/account surfaces (only XML + feed + import + publications moved)', () => {
  // After BL-204, importItems + publishProperty + syncPropertyPrice +
  // getPropertyPublication are thin wrappers (still declared locally for
  // back-compat). buildFeedXml is a re-export. The import path
  // (upsertPublication/replacePropertyPhotos) and the publications path
  // (publish/syncPrice/getPublication bodies) are gone. Every other
  // public + critical-private function must still be defined in
  // avito.service.ts. A future agent who tries to start an extraction
  // for stats / messages / OAuth / token / account without an approved
  // block fails here.
  const stillInService = [
    'getOAuthConnectUrl',
    'handleOAuthCallback',
    'fetchAvitoToken',
    'refreshAccessToken',
    'avitoFetch',
    'requireActiveAccount',
    'ingestIncomingMessage',
    'syncPropertyStats',
    'importItems', // thin wrapper
    'getAccountStatus',
    'disconnectAccount',
    'publishProperty', // thin DI wrapper after BL-204
    'syncPropertyPrice', // thin DI wrapper after BL-204
    'getPropertyPublication', // thin passthrough wrapper after BL-204
  ]
  for (const fn of stillInService) {
    const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\b`)
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `avito.service.ts must still declare ${fn} (as body or wrapper) — BL-204 must not extend beyond publishProperty + syncPropertyPrice + getPropertyPublication bodies`,
    )
  }
})

test('source-stability: no Avito token-at-rest encryption code introduced yet', () => {
  // AVITO-TOKEN-ENCRYPT-AT-REST-1 is deferred. Pin that the service
  // does not silently start encrypting tokens before the dedicated
  // security plan lands.
  assert.ok(
    !/encryptToken|decryptToken|tokenCipher|AVITO_TOKEN_ENCRYPT/i.test(AVITO_SERVICE_SRC),
    'avito.service.ts must not contain token encryption code in BL-197 — AVITO-TOKEN-ENCRYPT-AT-REST-1 is queued as planning-only',
  )
})

test('source-stability: no Redis / Arq / queue client introduced (BL-198 stays planning-only)', () => {
  // Mirror of the BL-195 negative pin, applied to avito.service.ts so
  // a future agent cannot kick off queue work here either.
  for (const queueLib of ['bullmq', 'ioredis', /\bredis\b/, '@redis/', /\barq\b/i, 'kue', 'bee-queue', 'bull']) {
    const re = typeof queueLib === 'string'
      ? new RegExp(`from\\s+['"]${queueLib}['"]`)
      : new RegExp(`from\\s+['"][^'"]*${queueLib.source}[^'"]*['"]`, queueLib.flags)
    assert.ok(
      !re.test(AVITO_SERVICE_SRC),
      `avito.service.ts must not import any queue / Redis client (${queueLib}) — BL-198 stays planning-only`,
    )
  }
})
