import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TOKEN-TEST-GAPS-1 / BL — Avito OAuth + token + refresh safety net.
//
// One cohesive file covering everything from env accessors through the
// retry-once contract in `avitoFetch`. The single file beats two-file split
// because every section shares the same source-scan target
// (`avito.service.ts`) and the same mirror helpers.
//
// Strict tests-only: no source changes; nothing in this file can touch the
// runtime; no live calls to Avito; no real credentials.
//
// Section 1 — endpoint constants (AVITO_API + AVITO_OAUTH_URL).
// Section 2 — env-var accessors (getClientId / getClientSecret /
//             getOAuthRedirectUri).
// Section 3 — fetchAvitoToken request shape + response parsing.
// Section 4 — refreshAccessToken contract (refresh-token rotation +
//             in-place account mutation).
// Section 5 — avitoFetch retry-once contract (Bearer header, 401 → refresh
//             once → recursive retry with `_retry = false`).
// Section 6 — getOAuthConnectUrl shape (random state, persistence, URL
//             query params, scope literal).
// Section 7 — handleOAuthCallback sequencing (state lookup → delete →
//             token exchange → profile → upsert).
// Section 8 — token-leak prevention (no token/secret in error / log /
//             redirect strings).
// Section 9 — security deferrals (AVITO-TOKEN-ENCRYPT-AT-REST-1 stays
//             planning-only; OAuth/token files not yet split).
//
// Source: backend/src/services/avito.service.ts + avito.controller.ts
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)
const AVITO_CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'avito.controller.ts'),
  'utf8',
)
// AVITO-OAUTH-EXTRACT-1 / BL-208 — OAuth surfaces moved:
//   • AVITO_OAUTH_URL + getClientId/getClientSecret/getOAuthRedirectUri → avito-oauth.config.ts
//   • getOAuthConnectUrl + handleOAuthCallback → avito-oauth.service.ts
// fetchAvitoToken / refreshAccessToken / avitoFetch + AVITO_API stay in
// avito.service.ts. Sections 3-5 source-scans below still target
// AVITO_SERVICE_SRC; sections 1-2 + 6-8 now target the OAuth files.
const AVITO_OAUTH_CONFIG_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-oauth.config.ts'),
  'utf8',
)
const AVITO_OAUTH_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito', 'avito-oauth.service.ts'),
  'utf8',
)

// ─── 1. Endpoint constants ──────────────────────────────────────────────

test('constant AVITO_API = "https://api.avito.ru" preserved', () => {
  assert.ok(
    /const\s+AVITO_API\s*=\s*['"]https:\/\/api\.avito\.ru['"]/.test(AVITO_SERVICE_SRC),
    'AVITO_API literal must remain "https://api.avito.ru" — every fetch builds on this',
  )
})

test('constant AVITO_OAUTH_URL = "https://avito.ru/oauth" preserved (BL-208: in avito-oauth.config.ts)', () => {
  assert.ok(
    /export\s+const\s+AVITO_OAUTH_URL\s*=\s*['"]https:\/\/avito\.ru\/oauth['"]/.test(AVITO_OAUTH_CONFIG_SRC),
    'AVITO_OAUTH_URL literal must remain "https://avito.ru/oauth" in avito-oauth.config.ts — used by getOAuthConnectUrl',
  )
  // Service file no longer declares this constant.
  assert.ok(
    !/const\s+AVITO_OAUTH_URL\s*=/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer declare AVITO_OAUTH_URL — moved by BL-208',
  )
})

test('BL-208: AVITO_API constant duplicated in avito-oauth.service.ts (matches service literal)', () => {
  // handleOAuthCallback profile fetch needs the API base. Pin both
  // copies byte-for-byte equal so a future agent who edits one without
  // the other fails immediately.
  assert.ok(
    /const\s+AVITO_API\s*=\s*['"]https:\/\/api\.avito\.ru['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must carry an identical AVITO_API constant',
  )
})

// ─── 2. Env-var accessors ───────────────────────────────────────────────

function mirrorGetClientId(env: Record<string, string | undefined>): string {
  const id = env['AVITO_CLIENT_ID']
  if (!id) throw new Error('AVITO_CLIENT_ID_NOT_CONFIGURED')
  return id
}

function mirrorGetClientSecret(env: Record<string, string | undefined>): string {
  const secret = env['AVITO_CLIENT_SECRET']
  if (!secret) throw new Error('AVITO_CLIENT_SECRET_NOT_CONFIGURED')
  return secret
}

function mirrorGetOAuthRedirectUri(env: Record<string, string | undefined>): string {
  const base = env['PUBLIC_API_BASE_URL'] ?? 'http://127.0.0.1:5001'
  return `${base.replace(/\/$/, '')}/api/avito/oauth/callback`
}

test('getClientId mirror: returns value when AVITO_CLIENT_ID is set', () => {
  assert.equal(mirrorGetClientId({ AVITO_CLIENT_ID: 'avito-id-123' }), 'avito-id-123')
})

test('getClientId mirror: throws AVITO_CLIENT_ID_NOT_CONFIGURED when missing/empty', () => {
  assert.throws(
    () => mirrorGetClientId({}),
    (err) => err instanceof Error && err.message === 'AVITO_CLIENT_ID_NOT_CONFIGURED',
  )
  assert.throws(
    () => mirrorGetClientId({ AVITO_CLIENT_ID: '' }),
    (err) => err instanceof Error && err.message === 'AVITO_CLIENT_ID_NOT_CONFIGURED',
  )
})

test('getClientSecret mirror: returns value when AVITO_CLIENT_SECRET is set', () => {
  assert.equal(mirrorGetClientSecret({ AVITO_CLIENT_SECRET: 'shh-secret' }), 'shh-secret')
})

test('getClientSecret mirror: throws AVITO_CLIENT_SECRET_NOT_CONFIGURED when missing/empty', () => {
  assert.throws(
    () => mirrorGetClientSecret({}),
    (err) => err instanceof Error && err.message === 'AVITO_CLIENT_SECRET_NOT_CONFIGURED',
  )
  assert.throws(
    () => mirrorGetClientSecret({ AVITO_CLIENT_SECRET: '' }),
    (err) => err instanceof Error && err.message === 'AVITO_CLIENT_SECRET_NOT_CONFIGURED',
  )
})

test('getOAuthRedirectUri mirror: appends /api/avito/oauth/callback to PUBLIC_API_BASE_URL', () => {
  assert.equal(
    mirrorGetOAuthRedirectUri({ PUBLIC_API_BASE_URL: 'https://api.comisio.ru' }),
    'https://api.comisio.ru/api/avito/oauth/callback',
  )
})

test('getOAuthRedirectUri mirror: strips trailing slash from PUBLIC_API_BASE_URL', () => {
  assert.equal(
    mirrorGetOAuthRedirectUri({ PUBLIC_API_BASE_URL: 'https://api.comisio.ru/' }),
    'https://api.comisio.ru/api/avito/oauth/callback',
  )
})

test('getOAuthRedirectUri mirror: falls back to http://127.0.0.1:5001 when PUBLIC_API_BASE_URL unset', () => {
  assert.equal(
    mirrorGetOAuthRedirectUri({}),
    'http://127.0.0.1:5001/api/avito/oauth/callback',
  )
})

test('source-scan: getClientId / getClientSecret / getOAuthRedirectUri env-var contracts preserved (BL-208: in avito-oauth.config.ts)', () => {
  assert.ok(
    /process\.env\.AVITO_CLIENT_ID\b/.test(AVITO_OAUTH_CONFIG_SRC),
    'getClientId must read process.env.AVITO_CLIENT_ID',
  )
  assert.ok(
    /process\.env\.AVITO_CLIENT_SECRET\b/.test(AVITO_OAUTH_CONFIG_SRC),
    'getClientSecret must read process.env.AVITO_CLIENT_SECRET',
  )
  assert.ok(
    /process\.env\.PUBLIC_API_BASE_URL\s*\?\?\s*['"]http:\/\/127\.0\.0\.1:5001['"]/.test(AVITO_OAUTH_CONFIG_SRC),
    'getOAuthRedirectUri must fall back to http://127.0.0.1:5001 when PUBLIC_API_BASE_URL is unset',
  )
  assert.ok(
    AVITO_OAUTH_CONFIG_SRC.includes('/api/avito/oauth/callback'),
    'OAuth callback path /api/avito/oauth/callback must remain in getOAuthRedirectUri',
  )
})

test('source-scan: env-accessor error codes literal-pinned (BL-208: in avito-oauth.config.ts)', () => {
  for (const code of [
    'AVITO_CLIENT_ID_NOT_CONFIGURED',
    'AVITO_CLIENT_SECRET_NOT_CONFIGURED',
  ]) {
    assert.ok(
      new RegExp(`throw\\s+new\\s+Error\\(\\s*['"]${code}['"]\\s*\\)`).test(AVITO_OAUTH_CONFIG_SRC),
      `Error code "${code}" must remain the env-accessor failure signal`,
    )
  }
})

// ─── 3. fetchAvitoToken request shape + response parsing ────────────────

test('source-scan: fetchAvitoToken POSTs to ${AVITO_API}/token (Avito token endpoint)', () => {
  assert.ok(
    /fetch\(\s*`\$\{AVITO_API\}\/token`/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken must POST to `${AVITO_API}/token`',
  )
})

test('source-scan: fetchAvitoToken sends Content-Type application/x-www-form-urlencoded', () => {
  // Avito token endpoint expects form-encoded body, not JSON. Pin the
  // header so a future agent who refactors to JSON breaks the test
  // first.
  assert.ok(
    /headers:\s*\{\s*['"]Content-Type['"]\s*:\s*['"]application\/x-www-form-urlencoded['"]\s*\}/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken must set Content-Type: application/x-www-form-urlencoded',
  )
})

test('source-scan: fetchAvitoToken body is `new URLSearchParams(params)` (form-encoded)', () => {
  assert.ok(
    /body:\s*new\s+URLSearchParams\(\s*params\s*\)/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken body must be `new URLSearchParams(params)` — form-encoded body',
  )
})

test('source-scan: fetchAvitoToken error message fallback chain (error_description → error → status)', () => {
  // Pin every link of the chain so the public error surface stays
  // stable even when Avito changes its error format.
  assert.ok(
    /text\(data\[['"]error_description['"]\]\)\s*\|\|\s*text\(data\[['"]error['"]\]\)\s*\|\|\s*`Avito token error \$\{response\.status\}`/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken error fallback must remain `error_description || error || \\`Avito token error ${status}\\``',
  )
})

test('source-scan: fetchAvitoToken returns { accessToken, refreshToken, expiresIn } with 86400 default', () => {
  assert.ok(
    /accessToken:\s*String\(data\[['"]access_token['"]\]\)/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken result.accessToken must remain `String(data["access_token"])`',
  )
  assert.ok(
    /refreshToken:\s*text\(data\[['"]refresh_token['"]\]\)\s*\?\?\s*['"]['"]/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken result.refreshToken must remain `text(data["refresh_token"]) ?? ""`',
  )
  assert.ok(
    /expiresIn:\s*Number\(data\[['"]expires_in['"]\]\s*\?\?\s*86400\)/.test(AVITO_SERVICE_SRC),
    'fetchAvitoToken result.expiresIn must default to 86400 (24h) when expires_in missing',
  )
})

// ─── 4. refreshAccessToken contract ─────────────────────────────────────

test('source-scan: refreshAccessToken throws AVITO_REFRESH_TOKEN_MISSING when refresh_token is empty', () => {
  assert.ok(
    /const\s+refreshToken\s*=\s*text\(account\[['"]refresh_token['"]\]\)[\s\S]{0,80}if\s*\(!refreshToken\)\s*throw\s+new\s+Error\(\s*['"]AVITO_REFRESH_TOKEN_MISSING['"]\s*\)/.test(AVITO_SERVICE_SRC),
    'refreshAccessToken must short-circuit with AVITO_REFRESH_TOKEN_MISSING when account.refresh_token is null/empty',
  )
})

test('source-scan: refreshAccessToken calls fetchAvitoToken with grant_type=refresh_token + client_id + client_secret + refresh_token', () => {
  // The exact 4-key shape passed to fetchAvitoToken — pin so a future
  // agent can't silently drop credentials or scope params.
  assert.ok(
    /fetchAvitoToken\(\s*\{\s*grant_type:\s*['"]refresh_token['"]\s*,\s*client_id:\s*getClientId\(\)\s*,\s*client_secret:\s*getClientSecret\(\)\s*,\s*refresh_token:\s*refreshToken\s*,?\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'refreshAccessToken must call fetchAvitoToken({ grant_type: "refresh_token", client_id, client_secret, refresh_token })',
  )
})

test('source-scan: refreshAccessToken computes expiresAt = new Date(Date.now() + expiresIn * 1000).toISOString()', () => {
  assert.ok(
    /const\s+expiresAt\s*=\s*new\s+Date\(\s*Date\.now\(\)\s*\+\s*tokens\.expiresIn\s*\*\s*1000\s*\)\.toISOString\(\)/.test(AVITO_SERVICE_SRC),
    'expiresAt must be computed as `new Date(Date.now() + expiresIn * 1000).toISOString()`',
  )
})

test('source-scan: refreshAccessToken UPDATE avito_accounts with { access_token, refresh_token (new || old), token_expires_at }', () => {
  // The "new || old" trick: if Avito returns an empty refresh_token,
  // re-use the old one rather than blanking it. Pin so a future agent
  // can't silently break refresh-token rotation.
  assert.ok(
    /\.update\(\s*\{\s*access_token:\s*tokens\.accessToken\s*,\s*refresh_token:\s*tokens\.refreshToken\s*\|\|\s*refreshToken\s*,\s*token_expires_at:\s*expiresAt\s*,?\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'refreshAccessToken UPDATE must be `{ access_token, refresh_token: tokens.refreshToken || refreshToken, token_expires_at }`',
  )
})

test('source-scan: refreshAccessToken updates the row by account id (.eq("id", account["id"]))', () => {
  assert.ok(
    /\.update\([\s\S]*?\)\s*\.eq\(\s*['"]id['"]\s*,\s*account\[['"]id['"]\]\s*\)/.test(AVITO_SERVICE_SRC),
    'refreshAccessToken UPDATE must scope by account.id (single-row target)',
  )
})

test('source-scan: refreshAccessToken mutates the account object in-place so subsequent avitoFetch sees fresh tokens', () => {
  // Pin all three in-place assignments. avitoFetch retries with the
  // same `account` reference — if any of these drops, the retry uses
  // the stale token and loops.
  for (const key of ['access_token', 'refresh_token', 'token_expires_at']) {
    assert.ok(
      new RegExp(`account\\[['"]${key}['"]\\]\\s*=`).test(AVITO_SERVICE_SRC),
      `refreshAccessToken must mutate account["${key}"] in-place so retry sees fresh ${key}`,
    )
  }
})

// ─── 5. avitoFetch retry-once contract ──────────────────────────────────

test('source-scan: avitoFetch signature carries the `_retry = true` default so recursion can disable it', () => {
  assert.ok(
    /async\s+function\s+avitoFetch\(\s*account\s*:[\s\S]{0,200}_retry\s*=\s*true/.test(AVITO_SERVICE_SRC),
    'avitoFetch signature must carry `_retry = true` default — the retry-once contract',
  )
})

test('source-scan: avitoFetch throws AVITO_TOKEN_MISSING when account.access_token is empty', () => {
  assert.ok(
    /const\s+token\s*=\s*text\(account\[['"]access_token['"]\]\)\s*\n\s*if\s*\(!token\)\s*throw\s+new\s+Error\(\s*['"]AVITO_TOKEN_MISSING['"]\s*\)/.test(AVITO_SERVICE_SRC),
    'avitoFetch must short-circuit with AVITO_TOKEN_MISSING when no access_token',
  )
})

test('source-scan: avitoFetch builds URL as `${AVITO_API}${path}` (path is caller-controlled)', () => {
  assert.ok(
    /fetch\(\s*`\$\{AVITO_API\}\$\{path\}`/.test(AVITO_SERVICE_SRC),
    'avitoFetch URL must remain `${AVITO_API}${path}`',
  )
})

test('source-scan: avitoFetch sends `Authorization: Bearer ${token}` + `Content-Type: application/json`', () => {
  assert.ok(
    /Authorization:\s*`Bearer\s*\$\{token\}`/.test(AVITO_SERVICE_SRC),
    'avitoFetch must send Authorization: Bearer ${token}',
  )
  assert.ok(
    /['"]Content-Type['"]\s*:\s*['"]application\/json['"]/.test(AVITO_SERVICE_SRC),
    'avitoFetch must send Content-Type: application/json by default',
  )
})

test('source-scan: avitoFetch spreads caller init.headers AFTER built-in headers (caller can override)', () => {
  assert.ok(
    /\.\.\.\(init\?\.headers\s*\?\?\s*\{\}\)/.test(AVITO_SERVICE_SRC),
    'avitoFetch must spread `...(init?.headers ?? {})` so callers can override per-call headers',
  )
})

test('source-scan: avitoFetch 401 branch refreshes then recurses with `_retry = false` (single retry)', () => {
  assert.ok(
    /if\s*\(\s*response\.status\s*===\s*401\s*&&\s*_retry\s*\)\s*\{\s*await\s+refreshAccessToken\(account\)\s*\n\s*return\s+avitoFetch\(account\s*,\s*path\s*,\s*init\s*,\s*false\)\s*\n?\s*\}/.test(AVITO_SERVICE_SRC),
    'avitoFetch 401 branch must remain: `refreshAccessToken(account)` then `return avitoFetch(account, path, init, false)` — single retry, no infinite loop',
  )
})

test('source-scan: avitoFetch retry contract — `_retry` is ONLY consumed in the 401 branch, never elsewhere', () => {
  // Negative pin: `_retry` must not appear in any other conditional.
  // If a future agent rewires the retry flag (e.g., to count attempts)
  // the test surfaces the change.
  const retryRefs = AVITO_SERVICE_SRC.match(/_retry\b/g) ?? []
  // Expected occurrences: the parameter default + one read in the
  // `if (response.status === 401 && _retry)` branch = 2 references.
  assert.equal(
    retryRefs.length,
    2,
    `avitoFetch must reference _retry in exactly 2 places (declaration + 401 guard). Found ${retryRefs.length} — retry strategy may have drifted.`,
  )
})

test('source-scan: avitoFetch non-401 error message fallback `payload.message || payload.error || Avito API <status>`', () => {
  assert.ok(
    /text\(payload\[['"]message['"]\]\)\s*\|\|\s*text\(payload\[['"]error['"]\]\)\s*\|\|\s*`Avito API \$\{response\.status\}`/.test(AVITO_SERVICE_SRC),
    'avitoFetch error fallback must remain `payload.message || payload.error || \\`Avito API ${status}\\``',
  )
})

test('source-scan: avitoFetch returns the parsed JSON payload on success (no shape coercion)', () => {
  // Avito API responses are passed through directly; downstream
  // consumers (importItems, syncPropertyStats etc.) project the
  // fields they need. Pin the passthrough so a future agent can't
  // silently introduce coercion that changes downstream behaviour.
  assert.ok(
    /const\s+payload\s*=\s*\(await\s+response\.json\(\)\.catch\(\(\)\s*=>\s*\(\{\}\)\)\)\s*as\s+Record<string,\s*unknown>/.test(AVITO_SERVICE_SRC),
    'avitoFetch must parse response.json() with `.catch(() => ({}))` fallback to `{}`',
  )
  assert.ok(
    /return\s+payload/.test(AVITO_SERVICE_SRC),
    'avitoFetch happy path must `return payload` directly (no field projection)',
  )
})

test('mirror: avitoFetch retry decision is pure given (status, _retry) — only (401, true) refreshes', () => {
  // Tiny pure-decision mirror of the 401 condition. Useful for
  // catching the (401, false) → no refresh case explicitly.
  function shouldRefresh(status: number, retry: boolean) {
    return status === 401 && retry
  }
  // The 4 corners.
  assert.equal(shouldRefresh(401, true), true, '401 + retry=true → refresh')
  assert.equal(shouldRefresh(401, false), false, '401 + retry=false → NO refresh (second-pass exit)')
  assert.equal(shouldRefresh(200, true), false, '200 + retry=true → no refresh')
  assert.equal(shouldRefresh(500, true), false, '5xx → no refresh; treated as API error')
  assert.equal(shouldRefresh(403, true), false, '403 → no refresh; treated as API error (not auth)')
})

// ─── 6. getOAuthConnectUrl shape + persistence (BL-208: targets avito-oauth.service.ts) ──

test('source-scan: getOAuthConnectUrl generates state via crypto.randomBytes(24).toString("hex") (48 hex chars)', () => {
  assert.ok(
    /const\s+state\s*=\s*crypto\.randomBytes\(\s*24\s*\)\.toString\(\s*['"]hex['"]\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'state must be generated via `crypto.randomBytes(24).toString("hex")` — 192 bits of entropy',
  )
})

test('source-scan: getOAuthConnectUrl persists state INTO avito_oauth_states tied to userId BEFORE returning the URL', () => {
  assert.ok(
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)\.insert\(\s*\{\s*state\s*,\s*user_id:\s*userId\s*\}\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'state must be INSERTed with shape `{ state, user_id: userId }` into avito_oauth_states',
  )
})

test('source-scan: getOAuthConnectUrl opportunistically purges states older than 15 minutes', () => {
  assert.ok(
    /\.lt\(\s*['"]created_at['"]\s*,\s*new\s+Date\(\s*Date\.now\(\)\s*-\s*15\s*\*\s*60\s*\*\s*1000\s*\)\.toISOString\(\)\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'state cleanup must remain `created_at < now - 15 * 60 * 1000` (15-minute TTL — separate hardening block queued)',
  )
})

test('source-scan: getOAuthConnectUrl URL params include response_type=code + client_id + redirect_uri + scope + state', () => {
  for (const key of ['response_type', 'client_id', 'redirect_uri', 'scope', 'state']) {
    assert.ok(
      new RegExp(`\\b${key}\\s*:`).test(AVITO_OAUTH_SERVICE_SRC),
      `OAuth connect URL must include "${key}" param`,
    )
  }
  assert.ok(
    /response_type:\s*['"]code['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'response_type must be "code"',
  )
})

test('source-scan: getOAuthConnectUrl scope literal preserved (6 scopes)', () => {
  assert.ok(
    AVITO_OAUTH_SERVICE_SRC.includes(
      'autoload:read autoload:write items:info messenger:read messenger:write stats:read user:read',
    ),
    'OAuth scope string must remain exactly "autoload:read autoload:write items:info messenger:read messenger:write stats:read user:read"',
  )
})

test('source-scan: getOAuthConnectUrl returns `{ url: \\`${AVITO_OAUTH_URL}?${params.toString()}\\` }`', () => {
  assert.ok(
    /return\s+\{\s*url:\s*`\$\{AVITO_OAUTH_URL\}\?\$\{params\.toString\(\)\}`\s*\}/.test(AVITO_OAUTH_SERVICE_SRC),
    'getOAuthConnectUrl return shape must remain `{ url: \\`${AVITO_OAUTH_URL}?${params.toString()}\\` }`',
  )
})

test('source-scan: getOAuthConnectUrl returned URL exposes NO token / secret / refresh_token', () => {
  const block = AVITO_OAUTH_SERVICE_SRC.match(/export\s+async\s+function\s+getOAuthConnectUrl[\s\S]*?return\s*\{[^}]*\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'getOAuthConnectUrl block not found')
  for (const banned of ['access_token', 'refresh_token', 'client_secret', 'AVITO_CLIENT_SECRET']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(block),
      `getOAuthConnectUrl body must NEVER reference "${banned}" — would risk leaking it into the URL`,
    )
  }
})

// ─── 7. handleOAuthCallback sequencing (BL-208: targets avito-oauth.service.ts) ──

test('source-scan: handleOAuthCallback throws AVITO_INVALID_STATE when state row missing', () => {
  assert.ok(
    /if\s*\(\s*stateErr\s*\|\|\s*!stateRow\s*\)\s*throw\s+new\s+Error\(\s*['"]AVITO_INVALID_STATE['"]\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'handleOAuthCallback must throw AVITO_INVALID_STATE on state miss — controller maps to ?avitoError=invalid_state',
  )
})

test('source-scan: handleOAuthCallback state lookup happens via .eq("state", state).maybeSingle()', () => {
  assert.ok(
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]*?\.eq\(\s*['"]state['"]\s*,\s*state\s*\)\s*\.maybeSingle\(\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'state lookup must use `.eq("state", state).maybeSingle()` — single-row contract',
  )
})

test('source-scan: handleOAuthCallback DELETEs the state row AFTER successful lookup (one-time use)', () => {
  assert.ok(
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)\.delete\(\)\.eq\(\s*['"]state['"]\s*,\s*state\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'handleOAuthCallback must DELETE the state row by `state` value — one-time use',
  )
})

test('handleOAuthCallback sequence: state lookup → delete → fetchAvitoToken → profile fetch → upsert (ordering pinned)', () => {
  const markers = [
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)[\s\S]*?\.maybeSingle\(\)/, // state lookup
    /['"]AVITO_INVALID_STATE['"]/,
    /\.from\(\s*['"]avito_oauth_states['"]\s*\)\.delete\(\)/, // state delete
    /fetchAvitoToken\(\s*\{\s*grant_type:\s*['"]authorization_code['"]/, // token exchange (now via deps)
    /\/core\/v1\/accounts\/self/, // profile fetch
    /\.from\(\s*['"]avito_accounts['"]\s*\)\.upsert/, // upsert account
  ]
  let cursor = -1
  for (const re of markers) {
    const block = AVITO_OAUTH_SERVICE_SRC.slice(cursor + 1)
    const idx = block.search(re)
    assert.ok(idx >= 0, `marker ${re} not found after position ${cursor}`)
    cursor += idx + 1
  }
})

test('source-scan: handleOAuthCallback fetchAvitoToken call uses grant_type=authorization_code + code + redirect_uri', () => {
  // After BL-208 fetchAvitoToken is invoked via the deps object —
  // `deps.fetchAvitoToken({ ... })`. The argument shape is unchanged.
  assert.ok(
    /(?:deps\.)?fetchAvitoToken\(\s*\{\s*grant_type:\s*['"]authorization_code['"]\s*,\s*client_id:\s*getClientId\(\)\s*,\s*client_secret:\s*getClientSecret\(\)\s*,\s*code\s*,\s*redirect_uri:\s*getOAuthRedirectUri\(\)\s*,?\s*\}\s*\)/.test(AVITO_OAUTH_SERVICE_SRC),
    'handleOAuthCallback must call (deps.)fetchAvitoToken({ grant_type: "authorization_code", client_id, client_secret, code, redirect_uri })',
  )
})

test('source-scan: handleOAuthCallback fetches Avito profile from /core/v1/accounts/self with Bearer header', () => {
  assert.ok(
    /fetch\(\s*`\$\{AVITO_API\}\/core\/v1\/accounts\/self`\s*,\s*\{\s*headers:\s*\{\s*Authorization:\s*`Bearer\s*\$\{tokens\.accessToken\}`/.test(AVITO_OAUTH_SERVICE_SRC),
    'handleOAuthCallback profile fetch must remain GET /core/v1/accounts/self with Authorization: Bearer ${tokens.accessToken}',
  )
})

test('source-scan: handleOAuthCallback upserts avito_accounts with the documented shape', () => {
  for (const key of [
    'user_id',
    'avito_user_id',
    'profile_name',
    'access_token',
    'refresh_token',
    'token_expires_at',
    'is_active',
  ]) {
    assert.ok(
      new RegExp(`${key}\\s*:`).test(AVITO_OAUTH_SERVICE_SRC),
      `handleOAuthCallback upsert must include "${key}"`,
    )
  }
  assert.ok(
    /onConflict:\s*['"]user_id['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito_accounts upsert must use onConflict: "user_id" (one row per user)',
  )
})

test('source-scan: handleOAuthCallback returns { userId, avitoUserId, profileName } only', () => {
  assert.ok(
    /return\s+\{\s*userId\s*,\s*avitoUserId\s*,\s*profileName\s*\}/.test(AVITO_OAUTH_SERVICE_SRC),
    'handleOAuthCallback must return only `{ userId, avitoUserId, profileName }`',
  )
})

// ─── 8. Token-leak prevention ───────────────────────────────────────────

test('avito.service.ts: NO template-literal interpolation of access/refresh/client_secret in throw messages', () => {
  // Strengthens the BL-197 / avito.contract guards: no `throw new
  // Error(`... ${access_token} ...`)` patterns anywhere in the file.
  const throwMessages = AVITO_SERVICE_SRC.match(/throw\s+new\s+Error\([^)]*\)/g) ?? []
  for (const msg of throwMessages) {
    for (const banned of ['access_token', 'refresh_token', 'client_secret']) {
      assert.ok(
        !new RegExp(`\\$\\{[^}]*${banned}[^}]*\\}`).test(msg),
        `throw message must not interpolate ${banned}: ${msg}`,
      )
    }
  }
})

test('avito.service.ts: NO logger.* calls expose access_token / refresh_token / client_secret', () => {
  // Negative pin scan on all logger calls in the service file.
  const loggerCalls = AVITO_SERVICE_SRC.match(/logger\.\w+\([^)]*\)/g) ?? []
  for (const call of loggerCalls) {
    for (const banned of ['access_token', 'refresh_token', 'client_secret']) {
      assert.ok(
        !new RegExp(`\\$\\{[^}]*${banned}[^}]*\\}`).test(call),
        `logger call must not interpolate ${banned}: ${call}`,
      )
    }
  }
})

test('avito.controller.ts: NO redirect URL interpolates access_token / refresh_token / client_secret', () => {
  // Redirect URLs leak via the browser history — pin no token field
  // is interpolated into any res.redirect template.
  const redirects = AVITO_CTRL_SRC.match(/res\.redirect\([^)]*\)/g) ?? []
  for (const r of redirects) {
    for (const banned of ['access_token', 'refresh_token', 'client_secret']) {
      assert.ok(
        !new RegExp(`\\$\\{[^}]*${banned}[^}]*\\}`).test(r),
        `redirect URL must not interpolate ${banned}: ${r}`,
      )
    }
  }
})

test('handleOAuthCallback never exposes tokens in its return value (controller redirect)', () => {
  const returnBlock = AVITO_OAUTH_SERVICE_SRC.match(/return\s+\{[\s\S]{0,200}profileName[\s\S]{0,40}\}/)?.[0] ?? ''
  assert.ok(returnBlock.length > 0, 'handleOAuthCallback return block not found')
  for (const banned of ['access_token', 'refresh_token', 'token_expires_at', 'client_secret']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(returnBlock),
      `handleOAuthCallback return shape must not carry ${banned}`,
    )
  }
})

// ─── 9. Security deferrals (planning-only invariants) ───────────────────

test('AVITO-TOKEN-ENCRYPT-AT-REST-1 remains planning-only: no token encryption helper present in service or OAuth modules', () => {
  // BL-208 retargets this scan to BOTH avito.service.ts AND the new
  // OAuth files. No token-encryption wrapper may appear in either.
  for (const banned of [
    'encryptAccessToken', 'decryptAccessToken',
    'encryptRefreshToken', 'decryptRefreshToken',
    'encryptToken', 'decryptToken',
    'tokenCipher', 'AVITO_TOKEN_ENCRYPT',
  ]) {
    const re = new RegExp(`\\b${banned}\\b`)
    for (const [label, src] of [
      ['avito.service.ts', AVITO_SERVICE_SRC],
      ['avito-oauth.service.ts', AVITO_OAUTH_SERVICE_SRC],
      ['avito-oauth.config.ts', AVITO_OAUTH_CONFIG_SRC],
    ] as const) {
      assert.ok(
        !re.test(src),
        `${banned} must not exist in ${label} — AVITO-TOKEN-ENCRYPT-AT-REST-1 is queued, not implemented`,
      )
    }
  }
})

test('BL-208: crypto import is now in avito-oauth.service.ts (single Node-std crypto across both files)', () => {
  // After BL-208 the crypto consumer (randomBytes) lives in
  // avito-oauth.service.ts. avito.service.ts dropped its crypto import
  // because no service-side caller needed it anymore.
  const oauthCryptoImports = AVITO_OAUTH_SERVICE_SRC.match(/from\s+['"][^'"]*crypto[^'"]*['"]/g) ?? []
  assert.equal(
    oauthCryptoImports.length,
    1,
    `avito-oauth.service.ts must keep exactly one crypto import (Node std lib). Found ${oauthCryptoImports.length}: ${oauthCryptoImports.join(', ')}`,
  )
  assert.ok(
    /from\s+['"]crypto['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must import crypto from the std-lib path `from "crypto"`',
  )
  // Negative pin: service must NOT re-introduce a crypto import (it
  // was orphaned when getOAuthConnectUrl moved out).
  const serviceCryptoImports = AVITO_SERVICE_SRC.match(/^import\s+[\s\S]*?from\s+['"][^'"]*crypto[^'"]*['"]/gm) ?? []
  assert.equal(
    serviceCryptoImports.length,
    0,
    `avito.service.ts must NOT import crypto after BL-208 — randomBytes consumer moved out. Found ${serviceCryptoImports.length}: ${serviceCryptoImports.join(', ')}`,
  )
})

test('No Redis / Arq / worker / queue import in avito.service.ts or the OAuth modules (BL-198 stays planning-only)', () => {
  for (const queueLib of ['bullmq', 'ioredis', /\bredis\b/, '@redis/', /\barq\b/i, 'kue', 'bee-queue', 'bull']) {
    const re = typeof queueLib === 'string'
      ? new RegExp(`from\\s+['"]${queueLib}['"]`)
      : new RegExp(`from\\s+['"][^'"]*${queueLib.source}[^'"]*['"]`, queueLib.flags)
    for (const [label, src] of [
      ['avito.service.ts', AVITO_SERVICE_SRC],
      ['avito-oauth.service.ts', AVITO_OAUTH_SERVICE_SRC],
      ['avito-oauth.config.ts', AVITO_OAUTH_CONFIG_SRC],
    ] as const) {
      assert.ok(
        !re.test(src),
        `${label} must not import any queue / Redis client (${queueLib})`,
      )
    }
  }
})

test('No Prisma migration introduces Avito token-encryption columns (AVITO-TOKEN-ENCRYPT-AT-REST-1 deferred)', () => {
  // The migrations directory is the source of truth for token at-rest
  // shape. The block must not introduce any column whose presence would
  // mean encryption is half-shipped. Pin: no migration mentions the
  // documented future column names.
  const migrationsDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  if (!fs.existsSync(migrationsDir)) return
  const dirs = fs.readdirSync(migrationsDir).filter((d) =>
    fs.statSync(path.join(migrationsDir, d)).isDirectory(),
  )
  for (const d of dirs) {
    const sqlPath = path.join(migrationsDir, d, 'migration.sql')
    if (!fs.existsSync(sqlPath)) continue
    const sql = fs.readFileSync(sqlPath, 'utf8')
    for (const banned of [
      'access_token_encrypted', 'refresh_token_encrypted',
      'access_token_cipher', 'refresh_token_cipher',
      'token_cipher', 'token_kms_id', 'token_dek_id',
    ]) {
      assert.ok(
        !new RegExp(`\\b${banned}\\b`).test(sql),
        `migration ${d} must not introduce "${banned}" — AVITO-TOKEN-ENCRYPT-AT-REST-1 is deferred to a security block`,
      )
    }
  }
})

test('source-stability: services/avito/ directory now contains avito-oauth.service.ts + avito-oauth.config.ts (BL-208); token extraction has NOT started', () => {
  // After BL-208 the directory legitimately contains OAuth files; the
  // token-extraction block (AVITO-TOKEN-EXTRACT-1) is still gated on
  // owner approval per BL-196 plan. Pin its absence via name regex.
  const dir = path.join(BACKEND_ROOT, 'src', 'services', 'avito')
  assert.ok(fs.existsSync(dir), 'services/avito/ must exist after BL-208')
  const actual = fs.readdirSync(dir)
  assert.ok(actual.includes('avito-oauth.service.ts'), 'avito-oauth.service.ts must exist after BL-208')
  assert.ok(actual.includes('avito-oauth.config.ts'), 'avito-oauth.config.ts must exist after BL-208')
  for (const entry of actual) {
    assert.ok(
      !/avito-(token|refresh)\b/i.test(entry),
      `services/avito/${entry} hints at token extraction — BL-196 requires a dedicated approved block`,
    )
  }
})

test('source-stability: avito.service.ts file still owns OAuth + token + refresh code (single-file shape)', () => {
  // Pin the existence of the four core OAuth/token exports + helpers
  // in this single file. If any has moved, the split has started
  // silently.
  const requiredExports = [
    /export\s+async\s+function\s+getOAuthConnectUrl/,
    /export\s+async\s+function\s+handleOAuthCallback/,
    /async\s+function\s+fetchAvitoToken/,
    /async\s+function\s+refreshAccessToken/,
    /async\s+function\s+avitoFetch/,
  ]
  for (const re of requiredExports) {
    assert.ok(
      re.test(AVITO_SERVICE_SRC),
      `avito.service.ts must continue to own ${re} — split is queued, not started`,
    )
  }
})

// ─── 10. BL-208 OAuth-extraction pins ───────────────────────────────────

test('BL-208: avito-oauth.config.ts exports AVITO_OAUTH_URL + getClientId/getClientSecret/getOAuthRedirectUri', () => {
  assert.ok(
    /export\s+const\s+AVITO_OAUTH_URL\s*=/.test(AVITO_OAUTH_CONFIG_SRC),
    'avito-oauth.config.ts must export AVITO_OAUTH_URL',
  )
  for (const name of ['getClientId', 'getClientSecret', 'getOAuthRedirectUri']) {
    const re = new RegExp(`export\\s+function\\s+${name}\\s*\\(`)
    assert.ok(re.test(AVITO_OAUTH_CONFIG_SRC), `avito-oauth.config.ts must export ${name}`)
  }
})

test('BL-208: avito-oauth.service.ts exports getOAuthConnectUrl + handleOAuthCallback + OAuthDeps type', () => {
  assert.ok(
    /export\s+async\s+function\s+getOAuthConnectUrl\s*\(/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must export getOAuthConnectUrl',
  )
  assert.ok(
    /export\s+async\s+function\s+handleOAuthCallback\s*\(/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must export handleOAuthCallback',
  )
  assert.ok(
    /export\s+type\s+OAuthDeps\s*=\s*\{/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must export OAuthDeps type',
  )
})

test('BL-208: OAuthDeps exposes ONLY fetchAvitoToken (token-refresh chain stays in service)', () => {
  const declMatch = AVITO_OAUTH_SERVICE_SRC.match(/export\s+type\s+OAuthDeps\s*=\s*\{[\s\S]*?\}/m)
  assert.ok(declMatch, 'OAuthDeps must be a type alias')
  const decl = declMatch![0]
  assert.ok(/fetchAvitoToken\s*:/.test(decl), 'OAuthDeps must declare fetchAvitoToken')
  for (const banned of ['refreshAccessToken', 'avitoFetch', 'requireActiveAccount', 'getAccountByUserId']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(decl),
      `OAuthDeps must NOT expose ${banned} — keep dependency surface minimal`,
    )
  }
})

test('BL-208: avito-oauth.service.ts imports config from ./avito-oauth.config + shared helpers from ./avito-shared', () => {
  assert.ok(
    /import\s*\{[^}]*AVITO_OAUTH_URL[^}]*\}\s*from\s*['"]\.\/avito-oauth\.config['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must import AVITO_OAUTH_URL from ./avito-oauth.config',
  )
  for (const helper of ['getClientId', 'getClientSecret', 'getOAuthRedirectUri']) {
    const re = new RegExp(`import\\s*\\{[\\s\\S]*?\\b${helper}\\b[\\s\\S]*?\\}\\s*from\\s*['"]\\.\\/avito-oauth\\.config['"]`)
    assert.ok(re.test(AVITO_OAUTH_SERVICE_SRC), `avito-oauth.service.ts must import ${helper} from ./avito-oauth.config`)
  }
  assert.ok(
    /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must import supabase from ./avito-shared',
  )
  assert.ok(
    /import\s*\{[^}]*\btext\b[^}]*\}\s*from\s*['"]\.\/avito-shared['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must import text from ./avito-shared',
  )
})

test('BL-208: avito-oauth.service.ts does NOT import from avito.service.ts (no circular import)', () => {
  assert.ok(
    !/from\s*['"]\.\.\/avito\.service['"]/.test(AVITO_OAUTH_SERVICE_SRC),
    'avito-oauth.service.ts must NOT import from ../avito.service — fetchAvitoToken is injected via OAuthDeps',
  )
})

test('BL-208: avito.service.ts no longer defines OAuth config helpers / AVITO_OAUTH_URL / OAuth function bodies', () => {
  // The wrappers still declare getOAuthConnectUrl + handleOAuthCallback;
  // the body fragments below must be absent from the service file.
  assert.ok(
    !/function\s+getClientId\s*\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer define getClientId — moved to avito-oauth.config.ts',
  )
  assert.ok(
    !/function\s+getClientSecret\s*\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer define getClientSecret — moved',
  )
  assert.ok(
    !/function\s+getOAuthRedirectUri\s*\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer define getOAuthRedirectUri — moved',
  )
  assert.ok(
    !/const\s+AVITO_OAUTH_URL\s*=/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer declare AVITO_OAUTH_URL — moved',
  )
  // OAuth body fragments gone (wrapper has no body content).
  assert.ok(
    !/crypto\.randomBytes\(/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer use crypto.randomBytes — getOAuthConnectUrl body moved out',
  )
  assert.ok(
    !/['"]AVITO_INVALID_STATE['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer reference AVITO_INVALID_STATE — handleOAuthCallback body moved out',
  )
  assert.ok(
    !/\/core\/v1\/accounts\/self/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must no longer reference /core/v1/accounts/self — handleOAuthCallback profile fetch moved out',
  )
})

test('BL-208: avito.service.ts imports OAuth surfaces (config helpers + DI wrappers)', () => {
  // refreshAccessToken still needs getClientId + getClientSecret.
  assert.ok(
    /import\s*\{[\s\S]*?\bgetClientId\b[\s\S]*?\bgetClientSecret\b[\s\S]*?\}\s*from\s*['"]\.\/avito\/avito-oauth\.config['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import getClientId + getClientSecret from ./avito/avito-oauth.config (refreshAccessToken still uses them)',
  )
  // OAuth function wrappers.
  assert.ok(
    /import\s*\{[\s\S]*?getOAuthConnectUrl\s+as\s+getOAuthConnectUrlImpl[\s\S]*?handleOAuthCallback\s+as\s+handleOAuthCallbackImpl[\s\S]*?\}\s*from\s*['"]\.\/avito\/avito-oauth\.service['"]/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must import getOAuthConnectUrlImpl + handleOAuthCallbackImpl from ./avito/avito-oauth.service',
  )
})

test('BL-208: avito.service.ts handleOAuthCallback wrapper injects { fetchAvitoToken } via DI factory', () => {
  assert.ok(
    /export\s+async\s+function\s+handleOAuthCallback\s*\(\s*code:\s*string\s*,\s*state:\s*string\s*\)\s*\{[\s\S]*?return\s+handleOAuthCallbackImpl\s*\(\s*code\s*,\s*state\s*,\s*\{\s*fetchAvitoToken\s*\}\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin handleOAuthCallback(code, state) wrapper that delegates with { fetchAvitoToken }',
  )
})

test('BL-208: avito.service.ts getOAuthConnectUrl wrapper is a static-style passthrough (no DI needed)', () => {
  assert.ok(
    /export\s+async\s+function\s+getOAuthConnectUrl\s*\(\s*userId:\s*string\s*\)\s*\{[\s\S]*?return\s+getOAuthConnectUrlImpl\s*\(\s*userId\s*\)/.test(AVITO_SERVICE_SRC),
    'avito.service.ts must keep a thin getOAuthConnectUrl(userId) passthrough wrapper',
  )
})

test('BL-208: refreshAccessToken (still in service) continues to call getClientId / getClientSecret (now imported from config)', () => {
  // The config helpers are imported back from ./avito/avito-oauth.config;
  // the call sites inside refreshAccessToken must remain.
  const fnIdx = AVITO_SERVICE_SRC.search(/async\s+function\s+refreshAccessToken/)
  assert.ok(fnIdx > 0, 'refreshAccessToken must remain in avito.service.ts')
  const fnSrc = AVITO_SERVICE_SRC.slice(fnIdx)
  assert.ok(/getClientId\s*\(\s*\)/.test(fnSrc), 'refreshAccessToken must still call getClientId()')
  assert.ok(/getClientSecret\s*\(\s*\)/.test(fnSrc), 'refreshAccessToken must still call getClientSecret()')
})

test('BL-208: avito-oauth.config.ts has no side-effects (pure exports — constants + tiny functions only)', () => {
  // Negative pin: the config module must not eagerly read process.env at
  // import time (outside the getter bodies) or perform any I/O. Only
  // definitions allowed.
  const codeOnly = AVITO_OAUTH_CONFIG_SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
  // Hand-rolled banned-substring scan (escaping `()`/`.` in a regex
  // literal is fragile — `.includes` is enough since we already stripped
  // comments).
  for (const banned of ['supabase', 'fetch(', 'await ', '.then(', 'setTimeout', 'setInterval', 'crypto.', 'crypto.randomBytes']) {
    assert.ok(
      !codeOnly.includes(banned),
      `avito-oauth.config.ts must not reference "${banned}" — config module must stay pure (no I/O, no side-effects at import time)`,
    )
  }
})

test('BL-208: AVITO_API constant in oauth.service matches the avito.service literal (byte-for-byte equal)', () => {
  // Pin both copies so a future agent who edits one without the other
  // fails immediately.
  const oauthApi = AVITO_OAUTH_SERVICE_SRC.match(/const\s+AVITO_API\s*=\s*(['"][^'"]+['"])/)?.[1] ?? ''
  const serviceApi = AVITO_SERVICE_SRC.match(/const\s+AVITO_API\s*=\s*(['"][^'"]+['"])/)?.[1] ?? ''
  assert.ok(oauthApi.length > 0 && serviceApi.length > 0, 'both AVITO_API literals must be locatable')
  assert.equal(oauthApi, serviceApi, 'AVITO_API must remain byte-for-byte equal across avito.service.ts and avito-oauth.service.ts')
})
