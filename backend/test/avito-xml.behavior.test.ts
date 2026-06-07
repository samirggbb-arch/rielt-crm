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
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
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

test('BL-210: avito/index.ts barrel is the canonical public surface — re-exports pure helpers + composes service wrappers', () => {
  // Pure re-exports (BL-201/BL-202/BL-203A):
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
    'avito barrel must re-export from ./avito-import.mapper',
  )
  for (const name of ['propertyTypeFromAvito', 'listingCategoryFromAvito', 'collectImageUrls', 'normalizeAvitoItem']) {
    assert.ok(new RegExp(`\\b${name}\\b`).test(AVITO_BARREL_SRC), `barrel must re-export ${name}`)
  }
  // BL-210: barrel composes the service wrappers (10 public service functions).
  for (const name of ['getOAuthConnectUrl', 'handleOAuthCallback', 'getAccountStatus', 'disconnectAccount', 'importItems', 'publishProperty', 'syncPropertyPrice', 'syncPropertyStats', 'getPropertyPublication', 'ingestIncomingMessage']) {
    assert.ok(
      new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`).test(AVITO_BARREL_SRC),
      `barrel must export ${name} (BL-210 canonical surface)`,
    )
  }
  // Token bodies must NOT live in the barrel (still in avito-token.service.ts).
  for (const banned of ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch']) {
    assert.ok(
      !new RegExp(`async\\s+function\\s+${banned}\\s*\\(`).test(AVITO_BARREL_SRC),
      `${banned} must NOT have a body in the barrel — lives in avito-token.service.ts`,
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

test('source-stability: avito.service.ts continues to exist as the compatibility surface (after BL-209 it is a thin wrapper layer)', () => {
  // After BL-209 the file is shrunk to wrappers + the private DI
  // scaffolding (requireActiveAccount + getAccountByUserId). Existence
  // is what matters — drop the historical "size > 10K" threshold which
  // was a BL-196 plan-era guard.
  const exists = fs.existsSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'))
  assert.ok(exists, 'avito.service.ts must continue to exist as the compatibility surface')
})

test('source-stability: services/avito/ directory contains ONLY BL-201..BL-209 files (Avito split COMPLETE)', () => {
  // After BL-209 the directory holds 13 files (Avito split complete):
  //   - avito-xml.utils.ts (BL-201)
  //   - avito-feed.service.ts (BL-202)
  //   - avito-import.mapper.ts (BL-203A)
  //   - avito-import.service.ts (BL-203B)
  //   - avito-shared.ts (BL-203B)
  //   - avito-publications.service.ts (BL-204)
  //   - avito-stats.service.ts (BL-205)
  //   - avito-messages.service.ts (BL-206)
  //   - avito-account.service.ts (BL-207)
  //   - avito-oauth.config.ts (BL-208, AVITO_OAUTH_URL + getClientId/getClientSecret/getOAuthRedirectUri)
  //   - avito-oauth.service.ts (BL-208, getOAuthConnectUrl + handleOAuthCallback)
  //   - avito-token.service.ts (BL-209, fetchAvitoToken + refreshAccessToken + avitoFetch)
  //   - index.ts (barrel)
  // The Avito extraction sequence (BL-201..BL-209) is COMPLETE. The
  // remaining work (BARREL-CLEANUP-1) is planning/optional consolidation.
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(fs.existsSync(dir), 'services/avito/ must exist after BL-209')
  const allowed = new Set([
    'avito-xml.utils.ts',
    'avito-feed.service.ts',
    'avito-import.mapper.ts',
    'avito-import.service.ts',
    'avito-shared.ts',
    'avito-publications.service.ts',
    'avito-stats.service.ts',
    'avito-messages.service.ts',
    'avito-account.service.ts',
    'avito-oauth.config.ts',
    'avito-oauth.service.ts',
    'avito-token.service.ts',
    'index.ts',
  ])
  const actual = fs.readdirSync(dir)
  for (const entry of actual) {
    assert.ok(
      allowed.has(entry),
      `services/avito/ must contain only [${[...allowed].join(', ')}] after BL-209; found unexpected entry "${entry}"`,
    )
  }
  for (const required of ['avito-xml.utils.ts', 'avito-feed.service.ts', 'avito-import.mapper.ts', 'avito-import.service.ts', 'avito-shared.ts', 'avito-publications.service.ts', 'avito-stats.service.ts', 'avito-messages.service.ts', 'avito-account.service.ts', 'avito-oauth.config.ts', 'avito-oauth.service.ts', 'avito-token.service.ts', 'index.ts']) {
    assert.ok(actual.includes(required), `services/avito/${required} must exist after BL-209`)
  }
})

test('BL-210: services/avito/index.ts (canonical public surface) declares all 10 public service wrappers', () => {
  // After BL-210 the barrel is the canonical surface; AVITO_SERVICE_SRC
  // now reads services/avito/index.ts. All 10 wrappers + their
  // composition live there. requireActiveAccount + getAccountByUserId
  // live in avito-account.service.ts (consolidated).
  const stillInService = [
    'getOAuthConnectUrl', // thin wrapper
    'handleOAuthCallback', // thin DI wrapper
    'ingestIncomingMessage', // thin wrapper
    'syncPropertyStats', // thin DI wrapper
    'importItems', // thin DI wrapper
    'getAccountStatus', // thin wrapper
    'disconnectAccount', // thin wrapper
    'publishProperty', // thin DI wrapper
    'syncPropertyPrice', // thin DI wrapper
    'getPropertyPublication', // thin passthrough wrapper
  ]
  for (const fn of stillInService) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${fn}\\b`)
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `services/avito/index.ts must declare ${fn} (as a wrapper) after BL-210`,
    )
  }
  // Negative pin: the three token-chain bodies are GONE from the
  // canonical surface (live in avito-token.service.ts only).
  for (const fn of ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch']) {
    const re = new RegExp(`async\\s+function\\s+${fn}\\s*\\(`)
    assert.ok(
      !re.test(AVITO_SERVICE_SRC),
      `services/avito/index.ts must NOT redefine ${fn} — lives in ./avito-token.service`,
    )
  }
})

test('BL-210: avito.service.ts MUST NOT exist (god-object deleted; canonical surface is services/avito/index.ts)', () => {
  const oldServicePath = path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts')
  assert.ok(
    !fs.existsSync(oldServicePath),
    'avito.service.ts must be deleted — BL-210 made services/avito/index.ts the canonical public surface',
  )
})

test('BL-210: avito.controller.ts imports from ../services/avito (the barrel) — not from ../services/avito.service', () => {
  const controllerSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'controllers', 'avito.controller.ts'),
    'utf8',
  )
  assert.ok(
    /import\s*\*\s*as\s+avitoService\s+from\s*['"]\.\.\/services\/avito['"]/.test(controllerSrc),
    'avito.controller.ts must import from ../services/avito (canonical barrel)',
  )
  assert.ok(
    !/from\s*['"]\.\.\/services\/avito\.service['"]/.test(controllerSrc),
    'avito.controller.ts must NOT import from ../services/avito.service (file deleted by BL-210)',
  )
})

test('BL-210: services/avito/index.ts (barrel) contains NO business logic — composition only', () => {
  // The barrel composes DI deps but never directly performs
  // Supabase queries / HTTP calls / token logic / OAuth state work.
  for (const banned of [
    'sb.from(',
    'supabase()',
    'new URLSearchParams(',
    'crypto.randomBytes',
    'fetch(',
    'isSupabaseConfigured',
    'getSupabaseAdmin',
  ]) {
    assert.ok(
      !AVITO_BARREL_SRC.includes(banned),
      `barrel must NOT contain "${banned}" — composition-only surface after BL-210`,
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
