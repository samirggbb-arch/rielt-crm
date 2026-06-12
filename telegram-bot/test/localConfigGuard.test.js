'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// LOCAL-DEV-TELEGRAM-ENV-1 — the local-config guard refuses a local/dev run pointed at
// a prod/staging backend, allows localhost, never leaks the token, and leaves the
// strict staging/prod path to runtimeGuard. Pure unit tests + a bot.js wiring scan.

const { evaluateLocalConfig, declaredEnv, hostOf, isLocalhost, isForbiddenHost } = require('../src/localConfigGuard')

const LOCAL = { APP_ENV: 'local', NODE_ENV: 'development', TELEGRAM_BOT_TOKEN: 'dev-token-value' }

// ── declaredEnv / helpers ─────────────────────────────────────────────────────
test('declaredEnv: APP_ENV wins; NODE_ENV=production → strict; default local', () => {
  assert.equal(declaredEnv({ APP_ENV: 'local' }), 'local')
  assert.equal(declaredEnv({ APP_ENV: 'development' }), 'local')
  assert.equal(declaredEnv({ APP_ENV: 'staging' }), 'staging')
  assert.equal(declaredEnv({ APP_ENV: 'prod' }), 'prod')
  // APP_ENV=local must NOT be re-classified to prod by a prod-looking URL.
  assert.equal(declaredEnv({ APP_ENV: 'local', CRM_API_URL: 'https://comisio.ru/api' }), 'local')
  assert.equal(declaredEnv({ NODE_ENV: 'production' }), 'prod-unknown')
  assert.equal(declaredEnv({}), 'local')
})

test('hostOf strips scheme/port/path/userinfo and parses IPv6', () => {
  assert.equal(hostOf('http://127.0.0.1:5001/api'), '127.0.0.1')
  assert.equal(hostOf('https://api.comisio.ru/api'), 'api.comisio.ru')
  assert.equal(hostOf('https://user:pass@staging.evometr.ru/x'), 'staging.evometr.ru')
  assert.equal(hostOf('http://[::1]:3000'), '::1')
  assert.equal(hostOf(''), '')
})

test('isLocalhost / isForbiddenHost', () => {
  assert.ok(isLocalhost('http://127.0.0.1:5001/api'))
  assert.ok(isLocalhost('http://localhost:5173'))
  assert.ok(!isLocalhost('https://comisio.ru/api'))
  assert.ok(isForbiddenHost('https://comisio.ru/api'))
  assert.ok(isForbiddenHost('https://api.comisio.ru/api')) // subdomain of comisio.ru
  assert.ok(isForbiddenHost('https://www.comisio.ru'))
  assert.ok(isForbiddenHost('https://staging.evometr.ru/api'))
  assert.ok(!isForbiddenHost('http://127.0.0.1:5001/api'))
})

// ── local mode enforcement ─────────────────────────────────────────────────────
test('local mode rejects CRM_API_URL on staging.evometr.ru', () => {
  const res = evaluateLocalConfig({ ...LOCAL, CRM_API_URL: 'https://staging.evometr.ru/api', CRM_APP_URL: 'http://127.0.0.1:5173' })
  assert.equal(res.level, 'fail')
  assert.ok(res.errors.some((e) => /prod\/staging host/.test(e) && /staging\.evometr\.ru/.test(e)))
})

test('local mode rejects CRM_API_URL on comisio.ru / api.comisio.ru', () => {
  for (const url of ['https://comisio.ru/api', 'https://api.comisio.ru/api']) {
    const res = evaluateLocalConfig({ ...LOCAL, CRM_API_URL: url, CRM_APP_URL: 'http://127.0.0.1:5173' })
    assert.equal(res.level, 'fail', `should fail for ${url}`)
    assert.ok(res.errors.some((e) => /prod\/staging host/.test(e)))
  }
})

test('local mode rejects a prod CRM_APP_URL too', () => {
  const res = evaluateLocalConfig({ ...LOCAL, CRM_API_URL: 'http://127.0.0.1:5001/api', CRM_APP_URL: 'https://comisio.ru' })
  assert.equal(res.level, 'fail')
  assert.ok(res.errors.some((e) => /CRM_APP_URL/.test(e)))
})

test('local mode ALLOWS localhost CRM_API_URL / CRM_APP_URL (ok)', () => {
  const res = evaluateLocalConfig({ ...LOCAL, CRM_API_URL: 'http://127.0.0.1:5001/api', CRM_APP_URL: 'http://127.0.0.1:5173' })
  assert.equal(res.level, 'ok')
  assert.equal(res.errors.length, 0)
})

test('non-localhost CRM_API_URL fails unless ALLOW_REMOTE_CRM_IN_LOCAL — but prod hosts stay blocked', () => {
  const base = { ...LOCAL, CRM_APP_URL: 'http://127.0.0.1:5173' }
  // A LAN host: blocked by default…
  assert.equal(evaluateLocalConfig({ ...base, CRM_API_URL: 'http://192.168.1.50:5001/api' }).level, 'fail')
  // …allowed (warn) with the override.
  const ovr = evaluateLocalConfig({ ...base, CRM_API_URL: 'http://192.168.1.50:5001/api', ALLOW_REMOTE_CRM_IN_LOCAL: '1' })
  assert.equal(ovr.level, 'warn')
  // The override NEVER unlocks a prod/staging host.
  const prod = evaluateLocalConfig({ ...base, CRM_API_URL: 'https://comisio.ru/api', ALLOW_REMOTE_CRM_IN_LOCAL: '1' })
  assert.equal(prod.level, 'fail')
})

test('local mode requires a token (presence only) and never returns the token value', () => {
  const missing = evaluateLocalConfig({ APP_ENV: 'local', CRM_API_URL: 'http://127.0.0.1:5001/api' })
  assert.equal(missing.level, 'fail')
  assert.ok(missing.errors.some((e) => /TELEGRAM_BOT_TOKEN is missing/.test(e)))
  // With a token present, the secret value must never appear anywhere in the result.
  const res = evaluateLocalConfig({ ...LOCAL, TELEGRAM_BOT_TOKEN: 'bot123:SUPER_SECRET_TOKEN_VALUE_1234567890', CRM_API_URL: 'http://127.0.0.1:5001/api' })
  assert.ok(!JSON.stringify(res).includes('SUPER_SECRET_TOKEN_VALUE_1234567890'), 'token must not leak into the guard result')
})

test('lease enabled in local mode → warning (not fatal)', () => {
  const res = evaluateLocalConfig({ ...LOCAL, CRM_API_URL: 'http://127.0.0.1:5001/api', TELEGRAM_RUNTIME_LEASE: '1' })
  assert.equal(res.level, 'warn')
  assert.ok(res.warnings.some((w) => /TELEGRAM_RUNTIME_LEASE/.test(w)))
})

// ── staging/prod path stays with runtimeGuard (no local enforcement here) ───────
test('staging/prod mode → ok regardless of URL (runtimeGuard owns strict checks)', () => {
  const staging = evaluateLocalConfig({ APP_ENV: 'staging', CRM_API_URL: 'https://staging.evometr.ru/api' })
  assert.equal(staging.level, 'ok')
  assert.equal(staging.mode, 'staging')
  const prod = evaluateLocalConfig({ APP_ENV: 'prod', CRM_API_URL: 'https://comisio.ru/api' })
  assert.equal(prod.level, 'ok')
  assert.equal(prod.mode, 'prod')
})

// ── bot.js wiring (source-scan) ─────────────────────────────────────────────────
test('bot.js runs the local-config gate before any backend contact + lease off for local', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  assert.ok(/require\('\.\/localConfigGuard'\)/.test(src), 'requires the local-config guard')
  const gateIdx = src.indexOf('localConfigCheck()')
  const diagIdx = src.indexOf('await startupDiagnostics()')
  assert.ok(gateIdx > 0 && diagIdx > gateIdx, 'localConfigCheck() runs before startupDiagnostics (before backend contact)')
  assert.ok(/if \(res\.level === 'fail'\)[\s\S]*?process\.exit\(1\)/.test(src), 'fail → process.exit(1)')
  // Lease stays off for local/dev by default (enabled only for strict staging/prod).
  assert.ok(/inspectRuntime\(process\.env, \{ dockerEnvFile \}\)\.strict/.test(src), 'leaseEnabled defaults to strict (off for local)')
})
