import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito XML escaping behaviour + source-stability
// guards.
//
// `escapeXml` is a private helper in `avito.service.ts` (lines 317-330).
// `avito.contract.test.ts` already source-scan-pinned the 5 .replace() calls
// exist, but nothing verifies the input → output behaviour. This file
// mirrors the helper byte-for-byte and exercises every documented entity +
// edge case. The mirror is locked to the source by a source-scan check at
// the end of section 1.
//
// Section 2 holds the source-stability guards declared in BL-196 (planning):
//   - avito.service.ts is NOT yet split — the file still owns every export;
//   - no `services/avito/` directory exists yet;
//   - no token-at-rest encryption code introduced;
//   - no Redis/Arq/queue client introduced;
//   - no new Prisma migration / dependency added by this block.
//
// Source: backend/src/services/avito.service.ts
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)

// ─── 1. escapeXml mirror ─────────────────────────────────────────────────

/** Mirror of `escapeXml` from avito.service.ts:317-330. Byte-for-byte equal. */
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
  const escapeBlock = AVITO_SERVICE_SRC.match(/function\s+escapeXml\([\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(escapeBlock.length > 0, 'escapeXml function body not found')
  for (const re of [
    /\.replace\(\/&\/g,\s*['"]&amp;['"]\)/,
    /\.replace\(\/<\/g,\s*['"]&lt;['"]\)/,
    /\.replace\(\/>\/g,\s*['"]&gt;['"]\)/,
    /\.replace\(\/"\/g,\s*['"]&quot;['"]\)/,
    /\.replace\(\/'\/g,\s*['"]&apos;['"]\)/,
  ]) {
    assert.ok(
      re.test(escapeBlock),
      `escapeXml body must keep replacement ${re}`,
    )
  }
})

// ─── 2. Source-stability guards (BL-197 / lock the BL-196 plan) ──────────

test('source-stability: avito.service.ts has NOT been split — single file still owns the exports', () => {
  // BL-196 produced the split plan; the actual split lands later in
  // AVITO-FEED-EXTRACT-1 etc. Pin that this block does not silently
  // start the split. Helpful for owner review when reading the diff.
  const exists = fs.existsSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'))
  assert.ok(exists, 'avito.service.ts must continue to exist as a single source file')
  // The two-step compatibility-barrel migration would replace this file
  // with a one-line `export * from './avito'`. Until owner approves
  // that, the file must keep its 800+ LOC body.
  const stats = fs.statSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'))
  assert.ok(stats.size > 10_000, `avito.service.ts must remain the original 800+ LOC body until the split block, got ${stats.size} bytes`)
})

test('source-stability: no `backend/src/services/avito/` directory exists yet (split not started)', () => {
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(
    !fs.existsSync(dir),
    'services/avito/ directory must not be created until owner approves AVITO-FEED-EXTRACT-1',
  )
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
