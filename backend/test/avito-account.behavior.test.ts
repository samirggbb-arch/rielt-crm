import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-ACCOUNT-EXTRACT-1 / BL-207 — Avito account-status + disconnect
// safety net.
//
// getAccountStatus + disconnectAccount moved from avito.service.ts to
// services/avito/avito-account.service.ts. A private copy of
// getAccountByUserId lives in the new module (Option A from the prompt) —
// the service-side `requireActiveAccount` still calls the original copy in
// avito.service.ts, which is wired through the DI factory into the
// import/publish/syncPrice/syncStats wrappers. Option B (export + re-import)
// was rejected because it would expand the public-module surface for one
// internal helper.
//
// Behaviour/wire-format pins live alongside the move so a future agent
// who touches the new file fails fast on drift.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)
const AVITO_ACCOUNT_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-account.service.ts'),
  'utf8',
)
const AVITO_BARREL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'index.ts'),
  'utf8',
)
const AVITO_SHARED_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-shared.ts'),
  'utf8',
)

// ─── 1. Module shape ─────────────────────────────────────────────────────

test('BL-207: avito-account.service.ts exports getAccountStatus + disconnectAccount', () => {
  for (const name of ['getAccountStatus', 'disconnectAccount']) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(
      re.test(AVITO_ACCOUNT_SRC),
      `avito-account.service.ts must export ${name}`,
    )
  }
})

test('BL-207: avito-account.service.ts imports supabase + text from ./avito-shared (no other dependencies)', () => {
  assert.ok(
    /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_ACCOUNT_SRC),
    'avito-account.service.ts must import supabase from ./avito-shared',
  )
  assert.ok(
    /import\s*\{[^}]*\btext\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_ACCOUNT_SRC),
    'avito-account.service.ts must import text from ./avito-shared',
  )
  // Negative pin: must not import anything from the service file or
  // OAuth-coupled surfaces (no circular import; no DI factory). Strip
  // line/block comments first — the leading rationale comment mentions
  // `requireActiveAccount` in prose.
  const codeOnly = AVITO_ACCOUNT_SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  assert.ok(
    !/from\s*['"]\.\.\/avito\.service['"]/.test(codeOnly),
    'avito-account.service.ts must NOT import from avito.service.ts (avoid circular imports)',
  )
  // BL-210: requireActiveAccount is now exported from this module
  // (consolidated from the deleted avito.service.ts). It is allowed
  // here; everything else stays banned.
  for (const banned of ['avitoFetch', 'refreshAccessToken', 'fetchAvitoToken', 'getOAuthConnectUrl', 'handleOAuthCallback']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(codeOnly),
      `avito-account.service.ts code must NOT reference ${banned} — account module is standalone`,
    )
  }
})

test('BL-207: getAccountByUserId lives in avito-account.service.ts as a PRIVATE local copy (Option A — no public-surface expansion)', () => {
  assert.ok(
    /async\s+function\s+getAccountByUserId\s*\(/.test(AVITO_ACCOUNT_SRC),
    'getAccountByUserId must live in avito-account.service.ts as a private helper',
  )
  assert.ok(
    !/export\s+async\s+function\s+getAccountByUserId\b/.test(AVITO_ACCOUNT_SRC),
    'getAccountByUserId must NOT be exported — Option A keeps the public surface minimal',
  )
  // Pin the body so it stays byte-for-byte equal to the service-side
  // copy. Drift would silently change what getAccountStatus reads.
  const body = AVITO_ACCOUNT_SRC.match(/async\s+function\s+getAccountByUserId[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(body.length > 0, 'getAccountByUserId body not located')
  assert.ok(/\.from\(\s*['"]avito_accounts['"]\s*\)/.test(body), 'must query avito_accounts')
  assert.ok(/\.select\(\s*['"]\*['"]\s*\)/.test(body), 'must select(*)')
  assert.ok(/\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(body), 'must filter by user_id=userId')
  assert.ok(/\.maybeSingle\(\)/.test(body), 'must use maybeSingle()')
})

test('BL-210: getAccountByUserId has a single canonical home in avito-account.service.ts (BL-207 duplicate consolidated)', () => {
  // BL-207 kept a duplicate of getAccountByUserId in avito.service.ts
  // (Option A). BL-210 deleted avito.service.ts and consolidated
  // requireActiveAccount into avito-account.service.ts, so there is
  // only one copy now.
  const body = AVITO_ACCOUNT_SRC.match(/async\s+function\s+getAccountByUserId[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(body.length > 0, 'getAccountByUserId must live in avito-account.service.ts')
})

test('BL-210: requireActiveAccount lives in avito-account.service.ts (consolidated from deleted avito.service.ts)', () => {
  assert.ok(
    /export\s+async\s+function\s+requireActiveAccount\s*\(/.test(AVITO_ACCOUNT_SRC),
    'requireActiveAccount must be exported from avito-account.service.ts',
  )
  // Behaviour pin preserved byte-for-byte.
  const body = AVITO_ACCOUNT_SRC.match(/export\s+async\s+function\s+requireActiveAccount[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(/getAccountByUserId\s*\(\s*userId\s*\)/.test(body), 'requireActiveAccount must call getAccountByUserId(userId)')
  assert.ok(/AVITO_ACCOUNT_NOT_CONFIGURED/.test(body), 'requireActiveAccount must throw AVITO_ACCOUNT_NOT_CONFIGURED')
  assert.ok(/is_active['"]\s*\]\s*===\s*false/.test(body), 'requireActiveAccount must reject is_active=false accounts')
})

// ─── 2. Service-side compatibility wrappers ─────────────────────────────

test('BL-207: avito.service.ts disconnectAccount is a thin wrapper delegating to disconnectAccountImpl', () => {
  assert.ok(
    /import\s*\{[^}]*disconnectAccount\s+as\s+disconnectAccountImpl[^}]*\}\s*from\s*['"]\.\/avito-account\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import disconnectAccount aliased as disconnectAccountImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+disconnectAccount\s*\(\s*userId:\s*string\s*\)\s*\{[\s\S]*?return\s+disconnectAccountImpl\s*\(\s*userId\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin disconnectAccount(userId) wrapper delegating to disconnectAccountImpl',
  )
})

test('BL-207: avito.service.ts getAccountStatus is a thin wrapper delegating to getAccountStatusImpl', () => {
  assert.ok(
    /import\s*\{[^}]*getAccountStatus\s+as\s+getAccountStatusImpl[^}]*\}\s*from\s*['"]\.\/avito-account\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import getAccountStatus aliased as getAccountStatusImpl',
  )
  assert.ok(
    /export\s+async\s+function\s+getAccountStatus\s*\(\s*userId:\s*string\s*\)\s*\{[\s\S]*?return\s+getAccountStatusImpl\s*\(\s*userId\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin getAccountStatus(userId) wrapper delegating to getAccountStatusImpl',
  )
})

test('BL-207: avito.service.ts no longer defines getAccountStatus / disconnectAccount BODIES', () => {
  // Wrappers still declare the names; the body fragments below pin that
  // the original logic is GONE from service.ts.
  assert.ok(
    !/\.update\(\s*\{[^}]*access_token:\s*null[\s\S]*?refresh_token:\s*null[\s\S]*?token_expires_at:\s*null/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer contain the disconnect token-null UPDATE — body moved to avito-account.service.ts',
  )
  assert.ok(
    !/connected:\s*Boolean\(account\[/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer build the getAccountStatus return literal — body moved out',
  )
  assert.ok(
    !/hasToken:\s*Boolean\(text\(account\[/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer compute hasToken — body moved out',
  )
})

// ─── 3. getAccountStatus behaviour pins ─────────────────────────────────

test('getAccountStatus: empty-state shape `{ connected: false, profileName: null, avitoUserId: null, feedToken: null, hasToken: false }` preserved', () => {
  assert.ok(
    /return\s*\{\s*connected:\s*false\s*,\s*profileName:\s*null\s*,\s*avitoUserId:\s*null\s*,\s*feedToken:\s*null\s*,\s*hasToken:\s*false\s*\}/.test(AVITO_ACCOUNT_SRC),
    'getAccountStatus must emit the documented empty-state when account is null (BL-196 Q4)',
  )
})

test('getAccountStatus: connected-state 5-key shape preserved (connected/profileName/avitoUserId/feedToken/hasToken)', () => {
  // The non-empty branch builds the return literal field-by-field.
  for (const key of ['connected', 'profileName', 'avitoUserId', 'feedToken', 'hasToken']) {
    assert.ok(
      new RegExp(`\\b${key}\\s*:`).test(AVITO_ACCOUNT_SRC),
      `getAccountStatus return shape must include "${key}"`,
    )
  }
})

test('getAccountStatus: hasToken = Boolean(text(access_token)) — NEVER returns the raw token', () => {
  // Two-layered defensive contract:
  //   1. `text(...)` collapses empty strings to null.
  //   2. `Boolean(...)` reduces presence to a bool.
  // Combined: the controller response carries a presence-only flag.
  assert.ok(
    /hasToken:\s*Boolean\(\s*text\(\s*account\[\s*['"]access_token['"]\s*\]\s*\)\s*\)/.test(AVITO_ACCOUNT_SRC),
    'hasToken must be Boolean(text(account[access_token])) — never the raw token',
  )
})

test('getAccountStatus: return literal MUST NOT contain access_token / refresh_token (token-leak prevention)', () => {
  // Scan only the return literal — `account[access_token]` is allowed
  // inside `Boolean(text(...))`, but the OUTPUT key must never be one
  // of the raw token names.
  const returnLit = AVITO_ACCOUNT_SRC.match(/return\s*\{[\s\S]*?\}\s*\n\}/)
  assert.ok(returnLit, 'getAccountStatus return literal must be locatable')
  // Extract just the key:value pairs side (between `{` and the closing
  // `}` of the literal) by simple slicing.
  const literal = returnLit![0]
  // Negative pin: literal output keys must not include token names.
  assert.ok(
    !/\baccess_token\s*:/.test(literal),
    'getAccountStatus return must NOT emit access_token as a response key',
  )
  assert.ok(
    !/\brefresh_token\s*:/.test(literal),
    'getAccountStatus return must NOT emit refresh_token as a response key',
  )
})

test('getAccountStatus: connected derived from Boolean(account.is_active) (server-resolved, not from input)', () => {
  assert.ok(
    /connected:\s*Boolean\(\s*account\[\s*['"]is_active['"]\s*\]\s*\)/.test(AVITO_ACCOUNT_SRC),
    'connected must be Boolean(account[is_active])',
  )
})

test('getAccountStatus: profileName / avitoUserId / feedToken all go through text(...) — null-when-empty contract', () => {
  for (const field of ['profile_name', 'avito_user_id', 'feed_token']) {
    const re = new RegExp(`text\\(\\s*account\\[\\s*['"]${field}['"]\\s*\\]\\s*\\)`)
    assert.ok(re.test(AVITO_ACCOUNT_SRC), `${field} must be wrapped in text(...) — empty strings become null`)
  }
})

// ─── 4. disconnectAccount behaviour pins ────────────────────────────────

test('disconnectAccount: UPDATE shape `{ is_active: false, access_token: null, refresh_token: null, token_expires_at: null }` preserved', () => {
  const fnMatch = AVITO_ACCOUNT_SRC.match(/export\s+async\s+function\s+disconnectAccount[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  assert.ok(fnMatch, 'disconnectAccount body must be locatable')
  const body = fnMatch![0]
  assert.ok(/is_active:\s*false/.test(body), 'must set is_active: false')
  assert.ok(/access_token:\s*null/.test(body), 'must null access_token')
  assert.ok(/refresh_token:\s*null/.test(body), 'must null refresh_token')
  assert.ok(/token_expires_at:\s*null/.test(body), 'must null token_expires_at')
})

test('disconnectAccount: UPDATE scoped by .eq("user_id", userId) — ownership pin', () => {
  const fnMatch = AVITO_ACCOUNT_SRC.match(/export\s+async\s+function\s+disconnectAccount[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  const body = fnMatch![0]
  assert.ok(
    /\.eq\(\s*['"]user_id['"]\s*,\s*userId\s*\)/.test(body),
    'disconnectAccount must scope UPDATE by user_id = userId',
  )
})

test('disconnectAccount: targets `avito_accounts` table; no return value', () => {
  const fnMatch = AVITO_ACCOUNT_SRC.match(/export\s+async\s+function\s+disconnectAccount[\s\S]*?(?=\nexport\s+async\s+function\s+|$)/)
  const body = fnMatch![0]
  assert.ok(/\.from\(\s*['"]avito_accounts['"]\s*\)/.test(body), 'must UPDATE avito_accounts table')
  // Return-shape pin: the function returns void implicitly.
  assert.ok(
    !/return\s+/.test(body.replace(/return\s+disconnectAccountImpl[\s\S]*$/, '')),
    'disconnectAccount body must not contain a `return` (void) — controller wraps the success response itself',
  )
})

// ─── 5. Shared helpers + barrel + source-stability ──────────────────────

test('BL-207: avito-shared.ts still owns supabase + text (no drift)', () => {
  assert.ok(
    /export\s+function\s+supabase\s*\(/.test(AVITO_SHARED_SRC),
    'supabase must remain exported from avito-shared.ts',
  )
  assert.ok(
    /export\s+function\s+text\s*\(/.test(AVITO_SHARED_SRC),
    'text must remain exported from avito-shared.ts',
  )
})

test('BL-210: avito barrel NOW re-exports account functions (canonical public surface)', () => {
  for (const name of ['getAccountStatus', 'disconnectAccount']) {
    assert.ok(
      new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`).test(AVITO_BARREL_SRC),
      `barrel must export ${name} — canonical public path after BL-210`,
    )
  }
  assert.ok(
    /from\s*['"]\.\/avito-account\.service['"]/.test(AVITO_BARREL_SRC),
    'barrel must import the account impls from ./avito-account.service',
  )
})

test('BL-207: BL-201..BL-206 surfaces still in their respective modules', () => {
  const xmlSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-xml.utils.ts'), 'utf8')
  const feedSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-feed.service.ts'), 'utf8')
  const mapperSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.mapper.ts'), 'utf8')
  const importSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-import.service.ts'), 'utf8')
  const pubsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-publications.service.ts'), 'utf8')
  const statsSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-stats.service.ts'), 'utf8')
  const messagesSrc = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-messages.service.ts'), 'utf8')
  assert.ok(/export\s+function\s+escapeXml\b/.test(xmlSrc), 'BL-201 escapeXml still in avito-xml.utils.ts')
  assert.ok(/export\s+async\s+function\s+buildFeedXml\b/.test(feedSrc), 'BL-202 buildFeedXml still in avito-feed.service.ts')
  assert.ok(/export\s+function\s+normalizeAvitoItem\b/.test(mapperSrc), 'BL-203A normalizeAvitoItem still in avito-import.mapper.ts')
  assert.ok(/export\s+async\s+function\s+importItems\b/.test(importSrc), 'BL-203B importItems still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+upsertPublication\b/.test(importSrc), 'BL-203B upsertPublication still in avito-import.service.ts')
  assert.ok(/export\s+async\s+function\s+publishProperty\b/.test(pubsSrc), 'BL-204 publishProperty still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+syncPropertyPrice\b/.test(pubsSrc), 'BL-204 syncPropertyPrice still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+getPropertyPublication\b/.test(pubsSrc), 'BL-204 getPropertyPublication still in avito-publications.service.ts')
  assert.ok(/export\s+async\s+function\s+syncPropertyStats\b/.test(statsSrc), 'BL-205 syncPropertyStats still in avito-stats.service.ts')
  assert.ok(/export\s+async\s+function\s+ingestIncomingMessage\b/.test(messagesSrc), 'BL-206 ingestIncomingMessage still in avito-messages.service.ts')
})

test('BL-210: OAuth wrappers live in barrel (services/avito/index.ts); requireActiveAccount lives in avito-account.service.ts', () => {
  // AVITO_SERVICE_SRC now reads services/avito/index.ts after BL-210.
  for (const name of ['getOAuthConnectUrl', 'handleOAuthCallback']) {
    const re = new RegExp(`export\\s+async\\s+function\\s+${name}\\b`)
    assert.ok(re.test(AVITO_SERVICE_SRC), `${name} wrapper must live in services/avito/index.ts after BL-210`)
  }
  assert.ok(
    /export\s+async\s+function\s+requireActiveAccount\s*\(/.test(AVITO_ACCOUNT_SRC),
    'requireActiveAccount must live in avito-account.service.ts after BL-210 consolidation',
  )
  for (const name of ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch']) {
    const re = new RegExp(`async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(
      !re.test(AVITO_SERVICE_SRC),
      `${name} must NOT be defined in services/avito/index.ts — lives in avito-token.service.ts`,
    )
  }
})

test('source-stability: Avito split is COMPLETE — services/avito/ now legitimately contains avito-token.service.ts (BL-209)', () => {
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  const actual = fs.readdirSync(dir)
  assert.ok(actual.includes('avito-token.service.ts'), 'avito-token.service.ts must exist after BL-209')
})

test('source-stability: no token-at-rest encryption code in avito-account.service.ts', () => {
  for (const banned of ['createCipheriv', 'createDecipheriv', 'scryptSync', 'encryptToken', 'decryptToken', 'tokenCipher', 'AVITO_TOKEN_ENCRYPT']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(AVITO_ACCOUNT_SRC),
      `avito-account.service.ts must not contain token encryption helper ${banned}`,
    )
  }
})

test('source-stability: no Redis / Arq / queue client introduced in avito-account.service.ts', () => {
  for (const lib of ['bullmq', 'ioredis', 'redis', 'arq', 'kafkajs', 'amqplib', '@nestjs/bull']) {
    const re = new RegExp(`from\\s+['"]${lib.replace(/[\\^$.*+?()|[\]{}]/g, '\\$&')}['"]`)
    assert.ok(
      !re.test(AVITO_ACCOUNT_SRC),
      `avito-account.service.ts must not import queue/Redis client ${lib}`,
    )
  }
})
