import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-RUNTIME-RELIABILITY-1 — source-scan contracts: runtime health is pure
// + secret-free, the bot records Telegram/backend/polling health, free text is
// never silently ignored (state-aware + capability fallback), and NO provider/
// ledger/AI was added. Existing intake (handleIntakeLead) stays in the chain.

const REPO = path.join(__dirname, '..', '..')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', rel), 'utf8')
const HEALTH = 'src/runtimeHealth.js'
const BOT = 'src/bot.js'
const BANNED = ['anthropic', 'openai', 'claude', 'requestClaude', 'aiUsageLedger', 'spendAiCredits']

test('runtimeHealth is pure (no network/provider) and secret-safe', () => {
  const src = readBot(HEALTH)
  assert.ok(/module\.exports\s*=/.test(src), 'exports a surface')
  assert.ok(!/\bfetch\s*\(/.test(src), 'no network')
  for (const b of BANNED) assert.ok(!new RegExp(b, 'i').test(src), `must not reference ${b}`)
  assert.ok(/function classifyError/.test(src) && /function redact/.test(src), 'classifyError + redact present')
  assert.ok(/bot\\d\+:\[A-Za-z0-9_-\]\{20,\}/.test(src), 'redact strips telegram bot-token form')
  // snapshot must not include raw secret-bearing fields.
  assert.ok(/function .*snapshot|snapshot\(\)/.test(src), 'snapshot present')
  assert.ok(!/process\.env\.TELEGRAM_BOT_TOKEN/.test(src), 'health module never reads the token')
})

test('health tracks the required runtime signals', () => {
  const src = readBot(HEALTH)
  for (const f of [
    'serviceStartedAt', 'lastUpdateReceivedAt', 'lastTelegramApiOkAt', 'lastTelegramApiErrorAt',
    'lastPollingErrorAt', 'pollingErrorCount', 'consecutivePollingErrors',
    'lastSendMessageOkAt', 'lastSendMessageErrorAt', 'lastBackendOkAt', 'lastBackendErrorAt', 'pollingActive',
  ]) {
    assert.ok(src.includes(f), `tracks ${f}`)
  }
})

test('bot wires health into tg() / crm() / poll loop', () => {
  const src = readBot(BOT)
  assert.ok(/require\(['"]\.\/runtimeHealth['"]\)/.test(src), 'bot requires runtimeHealth')
  assert.ok(/health\.recordTelegramApiOk\(\)/.test(src) && /health\.recordTelegramApiError\(/.test(src), 'tg() records Telegram health')
  assert.ok(/health\.recordBackendOk\(\)/.test(src) && /health\.recordBackendError\(/.test(src), 'crm() records backend health')
  assert.ok(/health\.recordPollingError\(/.test(src) && /health\.recordPollingOk\(\)/.test(src), 'poll records polling health')
  assert.ok(/health\.recordUpdateReceived\(\)/.test(src), 'poll records updates received')
  assert.ok(/health\.setPollingActive\(true\)/.test(src), 'poll marks polling active')
})

test('startup diagnostics never print the token; check getMe + backend health', () => {
  const src = readBot(BOT)
  assert.ok(/getMe OK/.test(src), 'logs getMe result')
  assert.ok(/set \(masked\)/.test(src), 'token shown masked only')
  // Never interpolate the raw token / telegramApi (which embeds the token) into logs.
  assert.ok(!/console\.(log|error|warn)\([^)]*\$\{token\}/.test(src), 'never logs the raw token')
  assert.ok(!/console\.(log|error|warn)\([^)]*telegramApi/.test(src), 'never logs the token-bearing API base')
})

test('optional health endpoint is env-gated and serves safe JSON only', () => {
  const src = readBot(BOT)
  assert.ok(/BOT_HEALTH_PORT/.test(src), 'health endpoint gated by BOT_HEALTH_PORT')
  assert.ok(/req\.url === '\/health'/.test(src) && /\/health\/telegram/.test(src), 'serves /health + /health/telegram')
  assert.ok(/health\.snapshot\(\)/.test(src), 'returns the safe snapshot')
})

test('non-silent fallbacks: state-aware guard before intake + capability fallback', () => {
  const src = readBot(BOT)
  // State-aware guard runs BEFORE the free-text lead intake (so a pending
  // selection never falls through to a new draft or an AI Coin spend).
  const guardIdx = src.indexOf('pendingAmbiguityByChat.get(chatId)')
  const intakeIdx = src.indexOf('await handleIntakeLead(message)') // call site, not the definition
  assert.ok(guardIdx > 0 && intakeIdx > 0 && guardIdx < intakeIdx, 'ambiguity guard precedes handleIntakeLead call')
  assert.ok(/STATE_AWAIT_TEXT/.test(src) && /жду выбор по предыдущему действию/.test(src), 'state-aware message present')
  assert.ok(/UNSUPPORTED_FALLBACK_TEXT/.test(src) && /пока не понял действие/.test(src), 'capability fallback present')
  assert.ok(/await send\(chatId, UNSUPPORTED_FALLBACK_TEXT/.test(src), 'fallback is actually sent (not silent)')
})

test('existing flows preserved: AI intake + /lead unchanged; no provider/ledger added', () => {
  const src = readBot(BOT)
  assert.ok(/aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(src), 'existing AI lead intake still in the chain (as the single-owner pipeline fallback)')
  assert.ok(/text === '\/lead'\) return handleLeadStart\(chatId\)/.test(src), '/lead command intact')
  // The reliability layer adds NO provider/ledger/AI to the bot.
  for (const b of ['anthropic', 'aiUsageLedger', 'spendAiCredits']) {
    assert.ok(!new RegExp(b, 'i').test(src), `bot must not add ${b}`)
  }
})

test('polling errors are classified + log-throttled (not noisy)', () => {
  const src = readBot(BOT)
  assert.ok(/lastLoggedPollErrorCode/.test(src), 'throttles repeated polling-error logs')
  assert.ok(/Polling error → \$\{c\.code\}/.test(src), 'logs the safe classified code')
})
