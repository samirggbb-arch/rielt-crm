import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito controller behaviour pins.
//
// Covers what `avito.contract.test.ts` does not (it focuses on routes +
// secret-leak guards). This file pins:
//   - getAccount defensive empty-state shape (intentional design per BL-196 Q4);
//   - oauthCallback redirect URL fragments (frontend reads these);
//   - feedXml mixed content-type quirk (XML on success, text/plain on 404 —
//     pinned per BL-196 Q5);
//   - per-handler 500 message texts byte-for-byte (BL-196 Q6);
//   - per-handler semantic-error → status code mappings (8 distinct branches);
//   - getStats query-param narrowing (only 7 or 30 days accepted);
//   - ingestIncomingMessage status mapping continuity with avito.contract pins.
//
// Source: backend/src/controllers/avito.controller.ts
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'avito.controller.ts'),
  'utf8',
)

// ─── 1. getAccount defensive empty-state (BL-196 Q4) ─────────────────────

test('getAccount defensive empty-state: returns the documented 5-key shape on catch', () => {
  // The fallback emits exactly:
  //   { connected: false, profileName: null, avitoUserId: null,
  //     feedToken: null, hasToken: false }
  // Frontend Integrations page renders against this shape — silent
  // drift breaks the "not connected" state.
  assert.ok(
    /res\.json\(\s*\{\s*connected:\s*false\s*,\s*profileName:\s*null\s*,\s*avitoUserId:\s*null\s*,\s*feedToken:\s*null\s*,\s*hasToken:\s*false\s*\}\s*\)/.test(CTRL_SRC),
    'getAccount catch must emit { connected: false, profileName: null, avitoUserId: null, feedToken: null, hasToken: false }',
  )
})

test('getAccount defensive empty-state: never emits 4xx/5xx (mirror of analytics BL-194 design)', () => {
  // The catch responds with res.json — never res.status(4xx|5xx). Pin
  // the absence of a status-bumping call inside the `getAccount`
  // function body.
  const getAccountBody = CTRL_SRC.match(/export\s+async\s+function\s+getAccount[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(getAccountBody.length > 0, 'getAccount function body not found')
  assert.ok(
    !/res\.status\(\s*[45]\d{2}\s*\)/.test(getAccountBody),
    'getAccount must NEVER emit a 4xx/5xx — defensive design pinned per BL-196 Q4',
  )
})

// ─── 2. oauthCallback redirect URLs (BL-196 frontend contract) ────────────

test('oauthCallback success redirects with `avitoConnected=1`', () => {
  assert.ok(
    /res\.redirect\(\s*`\$\{frontendUrl\}\/app\/properties\?avitoConnected=1`\s*\)/.test(CTRL_SRC),
    'oauthCallback success path must redirect to ${frontendUrl}/app/properties?avitoConnected=1',
  )
})

test('oauthCallback bad_request redirect when code or state missing', () => {
  assert.ok(
    /res\.redirect\(\s*`\$\{frontendUrl\}\/app\/properties\?avitoError=bad_request`\s*\)/.test(CTRL_SRC),
    'oauthCallback must redirect with avitoError=bad_request when code or state missing',
  )
})

test('oauthCallback invalid_state redirect when service throws AVITO_INVALID_STATE', () => {
  assert.ok(
    /message === ['"]AVITO_INVALID_STATE['"][\s\S]{0,200}res\.redirect\(\s*`\$\{frontendUrl\}\/app\/properties\?avitoError=invalid_state`\s*\)/.test(CTRL_SRC),
    'oauthCallback must map AVITO_INVALID_STATE to ?avitoError=invalid_state redirect',
  )
})

test('oauthCallback server_error redirect for any other thrown error (catch-all)', () => {
  assert.ok(
    /res\.redirect\(\s*`\$\{frontendUrl\}\/app\/properties\?avitoError=server_error`\s*\)/.test(CTRL_SRC),
    'oauthCallback must redirect with avitoError=server_error on any non-AVITO_INVALID_STATE failure',
  )
})

test('oauthCallback logs via logger.error (BL-189 carry-over — no console)', () => {
  assert.ok(
    /logger\.error\(\s*['"]\[avito oauth callback\] handler failed['"]\s*,\s*err\s*\)/.test(CTRL_SRC),
    'oauthCallback must keep `logger.error(\'[avito oauth callback] handler failed\', err)` — log filters depend on the prefix',
  )
})

// ─── 3. feedXml mixed content-type quirk (BL-196 Q5) ─────────────────────

test('feedXml 200 success emits `application/xml; charset=utf-8`', () => {
  assert.ok(
    /res\.setHeader\(\s*['"]Content-Type['"]\s*,\s*['"]application\/xml; charset=utf-8['"]\s*\)/.test(CTRL_SRC),
    'feedXml success must set Content-Type: application/xml; charset=utf-8',
  )
})

test('feedXml 404 failure emits **text/plain** "Feed not found" (intentional mixed-content quirk — pinned per BL-196 Q5)', () => {
  // The catch path uses res.status(404).send('Feed not found') — NOT
  // .json(). The current Avito feed contract relies on Avito ingesters
  // tolerating either content type. Pin so no future agent silently
  // converts this to JSON.
  assert.ok(
    /res\.status\(\s*404\s*\)\.send\(\s*['"]Feed not found['"]\s*\)/.test(CTRL_SRC),
    'feedXml 404 must remain res.status(404).send("Feed not found") — text/plain, not JSON. Documented quirk per BL-196 Q5.',
  )
  // Negative pin: explicitly NO .json call for the 404 path.
  const feedBody = CTRL_SRC.match(/export\s+async\s+function\s+feedXml[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(feedBody.length > 0, 'feedXml function body not found')
  assert.ok(
    !/res\.status\(\s*404\s*\)\.json\(/.test(feedBody),
    'feedXml 404 must not emit JSON — the mixed text/plain envelope is intentional',
  )
})

// ─── 4. Per-handler 500 message texts (BL-196 Q6 — byte-for-byte pin) ────

const FIVE_HUNDRED_TEXTS = [
  'Failed to disconnect Avito account',
  'Failed to build Avito OAuth URL',
  'Failed to import Avito items',
  'Failed to load Avito publication',
  'Failed to publish property to Avito',
  'Failed to sync price with Avito',
  'Failed to load Avito stats',
  'Failed to ingest Avito message',
] as const

for (const message of FIVE_HUNDRED_TEXTS) {
  test(`500 envelope: avito.controller emits "${message}" byte-for-byte`, () => {
    assert.ok(
      new RegExp(`res\\.status\\(\\s*500\\s*\\)\\.json\\(\\s*\\{\\s*error:\\s*['"]${message}['"]\\s*\\}\\s*\\)`).test(CTRL_SRC),
      `controller must emit res.status(500).json({ error: "${message}" }) — log filters / frontend toasts depend on this text`,
    )
  })
}

// ─── 5. Semantic-error → status code mappings (8 distinct branches) ──────

test('getOAuthConnect: AVITO_CLIENT_ID_NOT_CONFIGURED → 503', () => {
  assert.ok(
    /message === ['"]AVITO_CLIENT_ID_NOT_CONFIGURED['"][\s\S]{0,200}res\.status\(\s*503\s*\)\.json\(\s*\{\s*error:\s*['"]AVITO_CLIENT_ID не задан на сервере['"]\s*\}\s*\)/.test(CTRL_SRC),
    'AVITO_CLIENT_ID_NOT_CONFIGURED must map to 503 "AVITO_CLIENT_ID не задан на сервере"',
  )
})

test('importItems: AVITO_ACCOUNT_NOT_CONFIGURED OR AVITO_TOKEN_MISSING → 409', () => {
  assert.ok(
    /message === ['"]AVITO_ACCOUNT_NOT_CONFIGURED['"]\s*\|\|\s*message === ['"]AVITO_TOKEN_MISSING['"][\s\S]{0,200}res\.status\(\s*409\s*\)\.json\(\s*\{\s*error:\s*['"]Подключите аккаунт Авито перед импортом['"]\s*\}\s*\)/.test(CTRL_SRC),
    'importItems must map both AVITO_ACCOUNT_NOT_CONFIGURED and AVITO_TOKEN_MISSING to 409 "Подключите аккаунт Авито перед импортом"',
  )
})

test('publishProperty: NOT_FOUND → 404 "Property not found"', () => {
  // The publishProperty branch catches NOT_FOUND distinctly. Service
  // throws this when property lookup misses.
  const publishBody = CTRL_SRC.match(/export\s+async\s+function\s+publishProperty[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(publishBody.length > 0, 'publishProperty body not found')
  assert.ok(
    /message === ['"]NOT_FOUND['"][\s\S]{0,200}res\.status\(\s*404\s*\)\.json\(\s*\{\s*error:\s*['"]Property not found['"]\s*\}\s*\)/.test(publishBody),
    'publishProperty must map NOT_FOUND to 404 "Property not found"',
  )
})

test('publishProperty: AVITO_ACCOUNT_NOT_CONFIGURED → 409 "Подключите аккаунт Авито перед публикацией"', () => {
  const publishBody = CTRL_SRC.match(/export\s+async\s+function\s+publishProperty[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(
    /message === ['"]AVITO_ACCOUNT_NOT_CONFIGURED['"][\s\S]{0,200}res\.status\(\s*409\s*\)\.json\(\s*\{\s*error:\s*['"]Подключите аккаунт Авито перед публикацией['"]\s*\}\s*\)/.test(publishBody),
  )
})

test('syncPrice: AVITO_PUBLICATION_NOT_FOUND → 404 "Для объекта нет публикации Авито"', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+syncPrice[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(body.length > 0, 'syncPrice body not found')
  assert.ok(
    /message === ['"]AVITO_PUBLICATION_NOT_FOUND['"][\s\S]{0,200}res\.status\(\s*404\s*\)\.json\(\s*\{\s*error:\s*['"]Для объекта нет публикации Авито['"]\s*\}\s*\)/.test(body),
  )
})

test('syncPrice: AVITO_ACCOUNT_NOT_CONFIGURED → 409 "Подключите аккаунт Авито перед синхронизацией цены"', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+syncPrice[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(
    /message === ['"]AVITO_ACCOUNT_NOT_CONFIGURED['"][\s\S]{0,200}res\.status\(\s*409\s*\)\.json\(\s*\{\s*error:\s*['"]Подключите аккаунт Авито перед синхронизацией цены['"]\s*\}\s*\)/.test(body),
  )
})

test('getStats: AVITO_PUBLICATION_NOT_FOUND → 404 + AVITO_ACCOUNT_NOT_CONFIGURED → 409 "Подключите аккаунт Авито перед загрузкой статистики"', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+getStats[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(body.length > 0, 'getStats body not found')
  assert.ok(
    /message === ['"]AVITO_PUBLICATION_NOT_FOUND['"][\s\S]{0,200}res\.status\(\s*404\s*\)\.json\(\s*\{\s*error:\s*['"]Для объекта нет публикации Авито['"]\s*\}\s*\)/.test(body),
  )
  assert.ok(
    /message === ['"]AVITO_ACCOUNT_NOT_CONFIGURED['"][\s\S]{0,200}res\.status\(\s*409\s*\)\.json\(\s*\{\s*error:\s*['"]Подключите аккаунт Авито перед загрузкой статистики['"]\s*\}\s*\)/.test(body),
  )
})

test('ingestIncomingMessage: AVITO_ACCOUNT_NOT_CONFIGURED → 404 "Avito account not found"', () => {
  // Note: this branch uses 404 (not 409) — different from the other
  // not-configured branches. Pin the discrepancy.
  const body = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(body.length > 0, 'ingestIncomingMessage body not found')
  assert.ok(
    /message === ['"]AVITO_ACCOUNT_NOT_CONFIGURED['"][\s\S]{0,200}res\.status\(\s*404\s*\)\.json\(\s*\{\s*error:\s*['"]Avito account not found['"]\s*\}\s*\)/.test(body),
    'ingestIncomingMessage uniquely maps AVITO_ACCOUNT_NOT_CONFIGURED to 404 (not 409 like other handlers) — pin the discrepancy',
  )
})

// ─── 6. ingestIncomingMessage validation 400 envelopes ───────────────────

test('ingestIncomingMessage: 401 when webhook auth check fails (pre-body)', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(
    /res\.status\(\s*401\s*\)\.json\(\s*\{\s*error:\s*['"]Avito webhook is not authorized['"]\s*\}\s*\)/.test(body),
    '401 envelope text "Avito webhook is not authorized" must remain (avito.contract carry-over)',
  )
})

test('ingestIncomingMessage: 400 envelope text "avitoUserId, chatId and messageId are required" preserved', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(
    /res\.status\(\s*400\s*\)\.json\(\s*\{\s*error:\s*['"]avitoUserId, chatId and messageId are required['"]\s*\}\s*\)/.test(body),
  )
})

test('ingestIncomingMessage: 201 success status on ingest', () => {
  const body = CTRL_SRC.match(/export\s+async\s+function\s+ingestIncomingMessage[\s\S]*?^\}/m)?.[0] ?? ''
  assert.ok(
    /res\.status\(\s*201\s*\)\.json\(/.test(body),
    'successful ingest must emit 201',
  )
})

// ─── 7. getStats query-param narrowing (only 7 or 30 accepted) ───────────

test('getStats: days narrowing — only 7 or 30 accepted; everything else falls back to 7', () => {
  assert.ok(
    /const\s+rawDays\s*=\s*Number\(req\.query\['days'\]\s*\?\?\s*7\)/.test(CTRL_SRC),
    'rawDays default must be 7 when query.days is missing',
  )
  assert.ok(
    /const\s+days\s*=\s*rawDays\s*===\s*30\s*\?\s*30\s*:\s*7/.test(CTRL_SRC),
    'days narrowing must be `rawDays === 30 ? 30 : 7` — defensive contract; no arbitrary periods accepted',
  )
})

// ─── 8. disconnect: success shape `{ connected: false }` ─────────────────

test('disconnect: success emits `{ connected: false }` 200', () => {
  // Mirrors the getAccount empty-state's `connected: false` so the
  // frontend sees the same "not connected" payload regardless of which
  // endpoint resolved it.
  assert.ok(
    /res\.json\(\s*\{\s*connected:\s*false\s*\}\s*\)/.test(CTRL_SRC),
    'disconnect success must emit { connected: false } (200 by default)',
  )
})

// ─── 9. BL-191/192/193 carry-overs documented for avito ──────────────────

test('avito.controller continues NOT to adopt BL-191 respondError helper (intentional per BL-196 plan)', () => {
  // BL-191 introduced respondError but explicitly limited adoption to
  // tasks.controller. BL-196's Q1 confirmed avito stays on hand-written
  // res.status(...).json() envelopes until the split sequence lands.
  // Pin the negative so a future agent doesn't silently broaden BL-191.
  assert.ok(
    !/from\s+['"]\.\.\/utils\/respond-error['"]/.test(CTRL_SRC),
    'avito.controller must NOT yet import respondError — adoption is deferred to a future block',
  )
})
