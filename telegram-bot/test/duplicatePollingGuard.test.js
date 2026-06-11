'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-DUPLICATE-POLLING-GUARD-1 — on a TELEGRAM_409 (another consumer on the
// same bot token) the runtime degrades + stops polling. Health exposes a clear,
// secret-free reason. Pure tests + a source-scan of the bot.js wiring.

const { createRuntimeHealth, classifyError } = require('../src/runtimeHealth')

function clockable(start = 1_000_000) {
  let t = start
  return { now: () => t, set: (ms) => { t = ms } }
}

// ── A. Classification ─────────────────────────────────────────────────────────
test('A: a Telegram 409 error is classified as TELEGRAM_409', () => {
  assert.equal(classifyError(new Error('Conflict: terminated by other getUpdates request')).code, 'TELEGRAM_409')
  assert.equal(classifyError(new Error('409: Conflict')).code, 'TELEGRAM_409')
})

// ── B. Polling stop state ─────────────────────────────────────────────────────
test('B: recordDuplicatePolling stops polling + sets duplicate state', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordPollingOk()
  const res = h.recordDuplicatePolling(new Error('Conflict: terminated by other getUpdates request'))
  assert.equal(res.code, 'TELEGRAM_409')
  const snap = h.snapshot()
  assert.equal(snap.pollingActive, false)
  assert.equal(snap.duplicatePollingDetected, true)
  assert.equal(snap.pollingStoppedReason, 'duplicate_polling_consumer')
  assert.ok(snap.duplicatePollingDetectedAt) // timestamp set
})

// ── C. Health shape after 409 ─────────────────────────────────────────────────
test('C: health reports unhealthy (down) + secret-free reason after 409', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordDuplicatePolling(new Error('409 Conflict'))
  const snap = h.snapshot()
  assert.equal(snap.status, 'down') // not polling → unhealthy
  assert.equal(snap.lastError.code, 'TELEGRAM_409')
  assert.ok(snap.lastError.message && !/bot\d+:|[A-Za-z0-9_-]{30,}/.test(snap.lastError.message), 'no token-like substring in the message')
})

test('C2: a token in the error never leaks into health', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordDuplicatePolling(new Error('409 Conflict for bot123456789:AAH-SuperSecretTokenValue1234567890'))
  const json = JSON.stringify(h.snapshot())
  assert.ok(!/AAH-SuperSecretTokenValue1234567890/.test(json), 'token must be redacted from health')
})

// ── E. Non-409 errors do NOT trigger the duplicate-polling stop ───────────────
test('E: an ordinary transient error does not set duplicate state / does not stop', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordPollingError(Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }))
  const snap = h.snapshot()
  assert.equal(snap.duplicatePollingDetected, false)
  assert.equal(snap.pollingStoppedReason, null)
  assert.equal(snap.pollingActive, true) // still polling (transient)
  assert.equal(snap.lastError.code, 'ECONNRESET')
})

// ── F. recordDuplicatePolling is terminal, not a transient blip ───────────────
test('F: recordDuplicatePolling does not inflate the transient poll-error counters; idempotent', () => {
  const c = clockable()
  const h = createRuntimeHealth({ now: c.now })
  h.setPollingActive(true)
  h.recordDuplicatePolling(new Error('409'))
  h.recordDuplicatePolling(new Error('409')) // idempotent
  const snap = h.snapshot()
  assert.equal(snap.pollingErrorCount, 0, 'duplicate-polling is terminal, not counted as a retryable poll error')
  assert.equal(snap.duplicatePollingDetected, true)
})

// ── D. bot.js wiring (source-scan): 409 → stop polling, clear automations, break ─
test('D: bot.js stops polling on TELEGRAM_409 and never double-processes', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  // The poll loop is gated so a stop terminates it.
  assert.ok(/while \(!pollingStopped\)/.test(src), 'poll loop guarded by !pollingStopped')
  // 409 in the polling catch → stop + break (no aggressive retry).
  assert.ok(/classifyError\(err\)\.code === 'TELEGRAM_409'/.test(src), '409 detected in the polling catch')
  const stopBlock = src.match(/if \(health\.classifyError\(err\)\.code === 'TELEGRAM_409'\)\s*\{[\s\S]*?\}/)?.[0] ?? ''
  assert.ok(/stopPollingForDuplicate\(err\)/.test(stopBlock) && /break/.test(stopBlock), '409 → stopPollingForDuplicate + break')
  // stopPollingForDuplicate degrades health + stops the automation push interval.
  const fn = src.match(/function stopPollingForDuplicate[\s\S]*?\n}/)?.[0] ?? ''
  assert.ok(/health\.recordDuplicatePolling\(err\)/.test(fn), 'records duplicate polling in health')
  assert.ok(/clearInterval\(automationTimer\)/.test(fn), 'stops the automation push interval (no duplicate user messages)')
  assert.ok(/pollingStopped = true/.test(fn), 'sets the pollingStopped gate')
  // No token printed in the guard log.
  assert.ok(!/process\.env\.TELEGRAM_BOT_TOKEN/.test(fn), 'guard does not read the token')
})
