'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-RUNTIME-MANUAL-PROCESS-GUARD-1 — pure runtime-guard unit tests.
// No network/fs/process.exit; signals are injected. Token must never appear.

const { detectEnv, inspectRuntime, evaluateGuard, formatRuntimeLine } = require('../src/runtimeGuard')

test('detectEnv: classifies by CRM URL / APP_ENV / NODE_ENV', () => {
  assert.equal(detectEnv({ CRM_API_URL: 'https://comisio.ru/api' }), 'prod')
  assert.equal(detectEnv({ CRM_API_URL: 'https://staging.evometr.ru/api' }), 'staging')
  assert.equal(detectEnv({ APP_ENV: 'staging' }), 'staging')
  assert.equal(detectEnv({ NODE_ENV: 'production' }), 'prod-unknown') // production but unknown target
  assert.equal(detectEnv({ CRM_API_URL: 'http://127.0.0.1:5001/api' }), 'local')
  assert.equal(detectEnv({}), 'local')
})

test('local/dev mode is NEVER strict (does not warn/fail even outside a container)', () => {
  const info = inspectRuntime({ CRM_API_URL: 'http://127.0.0.1:5001/api' }, { dockerEnvFile: false })
  assert.equal(info.env, 'local')
  assert.equal(info.strict, false)
  assert.equal(evaluateGuard(info).level, 'ok')
})

test('staging OUTSIDE a container → WARN (default, non-fatal)', () => {
  const info = inspectRuntime({ CRM_API_URL: 'https://staging.evometr.ru/api', NODE_ENV: 'production' }, { dockerEnvFile: false })
  assert.equal(info.env, 'staging')
  assert.equal(info.strict, true)
  assert.equal(info.container, false)
  const g = evaluateGuard(info)
  assert.equal(g.level, 'warn')
  assert.match(g.message, /OUTSIDE a managed Docker container/)
})

test('prod OUTSIDE a container with TELEGRAM_REQUIRE_CONTAINER=1 → FAIL', () => {
  const info = inspectRuntime({ CRM_API_URL: 'https://comisio.ru/api', TELEGRAM_REQUIRE_CONTAINER: '1' }, { dockerEnvFile: false })
  assert.equal(info.env, 'prod')
  assert.equal(info.requireContainer, true)
  assert.equal(evaluateGuard(info).level, 'fail')
})

test('staging INSIDE a container (/.dockerenv) → OK', () => {
  const info = inspectRuntime({ CRM_API_URL: 'https://staging.evometr.ru/api' }, { dockerEnvFile: true })
  assert.equal(info.container, true)
  assert.equal(info.managed, true)
  assert.equal(evaluateGuard(info).level, 'ok')
})

test('container detected via container env var or 12-hex HOSTNAME', () => {
  assert.equal(inspectRuntime({ APP_ENV: 'prod', container: 'docker' }, {}).container, true)
  assert.equal(inspectRuntime({ APP_ENV: 'prod', HOSTNAME: 'a1b2c3d4e5f6' }, {}).container, true)
  assert.equal(inspectRuntime({ APP_ENV: 'prod', HOSTNAME: 'my-laptop' }, {}).container, false)
})

test('TELEGRAM_REQUIRE_CONTAINER falsey values do not force fail', () => {
  for (const v of ['0', 'false', 'no', '']) {
    const info = inspectRuntime({ CRM_API_URL: 'https://comisio.ru/api', TELEGRAM_REQUIRE_CONTAINER: v }, { dockerEnvFile: false })
    assert.equal(info.requireContainer, false, `"${v}" must not require container`)
    assert.equal(evaluateGuard(info).level, 'warn')
  }
})

test('startup line is informative and exposes NO token/secret', () => {
  const info = inspectRuntime({ CRM_API_URL: 'https://staging.evometr.ru/api', TELEGRAM_BOT_TOKEN: '123456:SECRET_TOKEN_VALUE', TELEGRAM_BOT_SECRET: 'topsecret' }, { dockerEnvFile: true })
  const line = formatRuntimeLine(info, 'rielt_crm_bot')
  assert.match(line, /env=staging/)
  assert.match(line, /container=true/)
  assert.match(line, /botUsername=@rielt_crm_bot/)
  assert.ok(!/SECRET_TOKEN_VALUE|topsecret|123456:/.test(line), 'no token/secret in the runtime line')
})

test('inspectRuntime is pure: same input → same output, no token in the descriptor', () => {
  const env = { CRM_API_URL: 'https://comisio.ru/api', TELEGRAM_BOT_TOKEN: 'x:y' }
  const a = inspectRuntime(env, { dockerEnvFile: true })
  const b = inspectRuntime(env, { dockerEnvFile: true })
  assert.deepEqual(a, b)
  assert.ok(!JSON.stringify(a).includes('x:y'), 'descriptor must not contain the token')
})
