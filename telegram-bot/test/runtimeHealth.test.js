'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-RUNTIME-RELIABILITY-1 — runtime health/diagnostics unit tests.
// Pure: no network, no provider, no secrets.

const { createRuntimeHealth, classifyError, redact } = require('../src/runtimeHealth')

function clockable(start = 1_000_000) {
  let t = start
  return { now: () => t, set: (ms) => { t = ms }, advance: (ms) => { t += ms } }
}

test('initial state: not polling → status down; safe shape', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  const snap = h.snapshot()
  assert.equal(snap.pollingActive, false)
  assert.equal(snap.status, 'down') // not polling yet
  assert.equal(snap.pollingErrorCount, 0)
  assert.equal(snap.updates.lastReceivedAt, null)
  assert.ok(snap.serviceStartedAt)
})

test('polling active + telegram ok + update received → status ok', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordTelegramApiOk()
  c.advance(1000)
  h.recordUpdateReceived()
  const snap = h.snapshot()
  assert.equal(snap.status, 'ok')
  assert.equal(snap.pollingActive, true)
  assert.ok(snap.updates.lastReceivedAt)
  assert.ok(snap.uptimeSec >= 1)
})

test('recordPollingError increments counters and degrades/falls to down', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordPollingError({ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
  let snap = h.snapshot()
  assert.equal(snap.pollingErrorCount, 1)
  assert.equal(snap.consecutivePollingErrors, 1)
  assert.equal(snap.status, 'degraded')
  assert.equal(snap.lastError.code, 'UND_ERR_CONNECT_TIMEOUT')
  h.recordPollingError({ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
  h.recordPollingError({ cause: { code: 'UND_ERR_CONNECT_TIMEOUT' } })
  snap = h.snapshot()
  assert.equal(snap.status, 'down') // >= 3 consecutive
  assert.equal(snap.consecutivePollingErrors, 3)
})

test('recordPollingOk clears the consecutive streak', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordPollingError({ message: 'fetch failed' })
  h.recordPollingOk()
  const snap = h.snapshot()
  assert.equal(snap.consecutivePollingErrors, 0)
  assert.equal(snap.pollingErrorCount, 1) // total preserved
})

test('classifyError maps known network + telegram codes to safe labels', () => {
  assert.equal(classifyError({ cause: { code: 'ENOTFOUND' } }).code, 'ENOTFOUND')
  assert.equal(classifyError({ code: 'ETIMEDOUT' }).code, 'ETIMEDOUT')
  assert.equal(classifyError(new Error('401: Unauthorized')).code, 'TELEGRAM_401')
  assert.equal(classifyError(new Error('Conflict: terminated by other getUpdates request')).code, 'TELEGRAM_409')
  assert.equal(classifyError(new Error('429: Too Many Requests')).code, 'TELEGRAM_429')
  assert.equal(classifyError(new Error('fetch failed')).code, 'NETWORK')
})

test('snapshot + stored error contain NO token/secret/raw user text', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  // Simulate an error whose message accidentally carries a bot-token-like string.
  h.recordTelegramApiError(new Error('failed for https://api.telegram.org/bot123456789:AAH-SuperSecretTokenValue1234567890/getUpdates'))
  const json = JSON.stringify(h.snapshot())
  assert.ok(!/AAH-SuperSecretTokenValue1234567890/.test(json), 'no raw token in snapshot')
  assert.ok(!/bot123456789:AA/.test(json), 'no bot<id>:<token> form in snapshot')
})

test('redact strips token-like substrings', () => {
  assert.ok(!/AAH-SuperSecretTokenValue1234567890/.test(redact('bot123:AAH-SuperSecretTokenValue1234567890 failed')))
})

// INFRA-BOT-CI-CD-HARDENING-1 — identity/build provenance in the snapshot.
test('meta: build/identity fields surface in snapshot (opts.meta + setMeta), no secrets', () => {
  const c = clockable()
  const h = createRuntimeHealth({
    now: c.now,
    meta: { serviceName: 'telegram-bot', role: 'telegram-bot', gitSha: 'abc1234', buildTime: '2026-06-14T00:00:00Z', imageVersion: 'main-abc1234' },
  })
  h.setMeta({ environment: 'prod', botUsername: '@Comisio_bot', container: true })
  const snap = h.snapshot()
  assert.equal(snap.serviceName, 'telegram-bot')
  assert.equal(snap.role, 'telegram-bot')
  assert.equal(snap.gitSha, 'abc1234')
  assert.equal(snap.buildTime, '2026-06-14T00:00:00Z')
  assert.equal(snap.imageVersion, 'main-abc1234')
  assert.equal(snap.environment, 'prod')
  assert.equal(snap.botUsername, '@Comisio_bot')
  assert.equal(snap.container, true)
  // meta must not clobber runtime fields
  assert.equal(snap.pollingActive, false)
  assert.ok('lease' in snap)
})

test('meta defaults to null fields when not provided', () => {
  const c = clockable()
  const snap = createRuntimeHealth({ now: c.now }).snapshot()
  assert.equal(snap.serviceName, null)
  assert.equal(snap.gitSha, null)
  assert.equal(snap.botUsername, null)
})

test('sendMessage + backend health recorded independently', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.recordSendOk()
  h.recordBackendError({ message: 'CRM request failed: 500' })
  const snap = h.snapshot()
  assert.ok(snap.sendMessage.lastOkAt)
  assert.ok(snap.backend.lastErrorAt)
  assert.equal(snap.backend.lastOkAt, null)
})
