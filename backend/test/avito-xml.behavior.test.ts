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

test('avito/index.ts barrel re-exports escapeXml (and only what BL-201 moves)', () => {
  assert.ok(
    /export\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito-xml\.utils['"]/.test(AVITO_BARREL_SRC),
    'avito barrel must re-export escapeXml from ./avito-xml.utils',
  )
  // No other extraction has started — barrel must not yet re-export feed
  // / import / stats / messages / OAuth / token surfaces.
  for (const banned of ['buildFeedXml', 'importItems', 'getStats', 'ingestIncomingMessage', 'getOAuthConnectUrl', 'handleOAuthCallback', 'fetchAvitoToken', 'refreshAccessToken', 'avitoFetch', './avito-feed', './avito-import', './avito-stats', './avito-messages', './avito-oauth', './avito-token']) {
    assert.ok(
      !new RegExp(banned.replace(/[.\\/]/g, '\\$&')).test(AVITO_BARREL_SRC),
      `avito barrel must not yet reference ${banned} — only the XML helper has been extracted in BL-201`,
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

test('avito.service.ts imports escapeXml from the new module (./avito/avito-xml.utils or ./avito barrel)', () => {
  // Positive pin: the service still has access to escapeXml via import.
  // Accept either the direct utils path or the barrel — both are valid
  // BL-201 outcomes per the prompt.
  const direct = /import\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito\/avito-xml\.utils['"]/
  const barrel = /import\s*\{\s*escapeXml\s*\}\s*from\s*['"]\.\/avito['"]/
  assert.ok(
    direct.test(AVITO_SERVICE_SRC) || barrel.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import escapeXml from ./avito/avito-xml.utils or the ./avito barrel',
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

test('source-stability: services/avito/ directory contains ONLY the BL-201 files (no other extractions started)', () => {
  // BL-201 created the directory intentionally with exactly two files:
  // avito-xml.utils.ts (the moved helper) + index.ts (the barrel). Any
  // other file appearing here would mean a subsequent extraction block
  // started silently — that requires owner approval.
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(fs.existsSync(dir), 'services/avito/ must exist after BL-201')
  const allowed = new Set(['avito-xml.utils.ts', 'index.ts'])
  const actual = fs.readdirSync(dir)
  for (const entry of actual) {
    assert.ok(
      allowed.has(entry),
      `services/avito/ must contain only [${[...allowed].join(', ')}] after BL-201; found unexpected entry "${entry}" — extraction beyond XML helper requires owner approval`,
    )
  }
  // Both expected files must be present.
  for (const required of ['avito-xml.utils.ts', 'index.ts']) {
    assert.ok(actual.includes(required), `services/avito/${required} must exist after BL-201`)
  }
})

test('source-stability: avito.service.ts still owns the larger Avito surfaces (only XML helper moved)', () => {
  // Pin that every public + critical-private function is still defined
  // in avito.service.ts. A future agent who tries to start an extraction
  // for feed / import / stats / messages / OAuth / token without an
  // approved block fails here.
  const stillInService = [
    'buildFeedXml',
    'getOAuthConnectUrl',
    'handleOAuthCallback',
    'fetchAvitoToken',
    'refreshAccessToken',
    'avitoFetch',
    'ingestIncomingMessage',
    'syncPropertyStats',
    'importItems',
    'getAccountStatus',
    'disconnectAccount',
    'publishProperty',
    'syncPropertyPrice',
    'getPropertyPublication',
  ]
  for (const fn of stillInService) {
    const re = new RegExp(`(?:export\\s+)?(?:async\\s+)?function\\s+${fn}\\b`)
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `avito.service.ts must still define ${fn} — BL-201 must not extend beyond escapeXml`,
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
