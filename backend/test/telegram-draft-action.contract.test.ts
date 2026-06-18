import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-DRAFT-ACTION-FLOW-1 — source-scan contracts for the Telegram bot's
// draft/confirmation foundation. Locks the safety invariants without running the
// bot or any network: namespaced callbacks, confirm-before-write, no provider
// call from the bot's draft layer, TTL/expiry, dev-gated test command.

const REPO = path.join(__dirname, '..', '..')
const readBot = (rel: string) => fs.readFileSync(path.join(REPO, 'telegram-bot', 'src', rel), 'utf8')
const MODULE = 'draftActions.js'
const BOT = 'bot.js'
const PROVIDER_BANNED = ['anthropic', 'openai', 'api\\.anthropic\\.com', 'sk-ant', 'requestClaudeJson', 'x-api-key']

test('draftActions module exists and is pure (no network / no provider)', () => {
  const src = readBot(MODULE)
  assert.ok(/module\.exports\s*=/.test(src), 'exports a CommonJS surface')
  assert.ok(!/\bfetch\s*\(/.test(src), 'draft module makes no network call')
  assert.ok(!/require\(['"](?:axios|node-fetch)['"]\)/.test(src), 'no http client required')
  for (const banned of PROVIDER_BANNED) {
    assert.ok(!new RegExp(banned, 'i').test(src), `draft module must not reference ${banned}`)
  }
})

test('callback data is namespaced + action-allowlisted (safe parse)', () => {
  const src = readBot(MODULE)
  assert.ok(/DRAFT_CALLBACK_NS\s*=\s*'draft'/.test(src), "namespace is 'draft'")
  // BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — 'enrich' was added by TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1
  // ("🧠 Улучшить ИИ"); the action allowlist is still closed/safe.
  assert.ok(/DRAFT_CALLBACK_ACTIONS\s*=\s*\[\s*'confirm',\s*'edit',\s*'cancel'(?:,\s*'enrich')?\s*\]/.test(src), 'action allowlist confirm/edit/cancel (+enrich)')
  assert.ok(/Buffer\.byteLength\([^)]*\)\s*>\s*64/.test(src), 'enforces the 64-byte callback_data limit')
  assert.ok(/function parseDraftCallback/.test(src) && /return null/.test(src), 'parse rejects malformed data safely')
})

test('full draft status set + TTL expiry are present', () => {
  const src = readBot(MODULE)
  for (const s of ['draft_created', 'awaiting_confirmation', 'confirmed', 'cancelled', 'expired', 'failed']) {
    assert.ok(src.includes(s), `status ${s} defined`)
  }
  assert.ok(/DRAFT_TTL_MS\s*=\s*30\s*\*\s*60\s*\*\s*1000/.test(src), 'TTL is 30 minutes')
  assert.ok(/isExpired\(draft\)/.test(src), 'confirm checks expiry')
  assert.ok(/status:\s*DRAFT_STATUS\.EXPIRED/.test(src), 'expired drafts are rejected')
})

test('confirm-before-write: the CRM/intent executor runs ONLY inside handleDraftConfirm', () => {
  const src = readBot(MODULE)
  // The only place `handler.execute(` is invoked is the confirm path.
  const execCalls = (src.match(/handler\.execute\(/g) || []).length
  assert.equal(execCalls, 1, 'exactly one execute() call site (the confirm handler)')
  const confirmBlock = src.match(/async function handleDraftConfirm[\s\S]*?\n}/)
  assert.ok(confirmBlock && /handler\.execute\(/.test(confirmBlock[0]), 'execute() lives in handleDraftConfirm')
  // The no-op test intent must not write to a CRM.
  assert.ok(/registerTestNoopIntent/.test(src) && /запись в CRM не выполнялась/.test(src), 'test intent is an explicit no-op')
})

test('edit is a safe placeholder; usage hook is non-sensitive', () => {
  const src = readBot(MODULE)
  assert.ok(/Редактирование черновика будет добавлено/.test(src), 'edit placeholder copy present')
  // recordDraftEvent forwards only type + intentType (no payload/PII).
  const hook = src.match(/function recordDraftEvent[\s\S]*?\n}/)
  assert.ok(hook, 'recordDraftEvent present')
  assert.ok(/type:\s*evt\.type,\s*intentType:\s*evt\.draft\.intentType/.test(hook![0]), 'hook emits only type + intentType')
  assert.ok(!/payload/.test(hook![0]), 'usage hook never includes payload/PII')
})

test('bot.js wires the draft flow safely (namespaced branch, dev-gated demo, durable confirm)', () => {
  const src = readBot(BOT)
  assert.ok(/require\(['"]\.\/draftActions['"]\)/.test(src), 'bot requires the draft module')
  assert.ok(/if \(type === 'draft'\)/.test(src), 'callback dispatcher has a namespaced draft branch')
  assert.ok(/parseDraftCallback\(data\)/.test(src), 'draft callbacks are safe-parsed')
  // TELEGRAM-DRAFT-PERSISTENCE-1 — confirm/cancel now resolve against the DURABLE
  // backend store (atomic exactly-once + server-side execute), not the in-memory Map.
  assert.ok(/draftClient\.confirm\(parsed\.draftId, chatId\)/.test(src), 'confirm routed to the durable draft client')
  assert.ok(/draftClient\.cancel\(parsed\.draftId, chatId\)/.test(src), 'cancel routed to the durable draft client')
  assert.ok(/handleDraftEdit\(draftStore, parsed\.draftId\)/.test(src), 'edit is still the in-memory placeholder')
  // Drafts are persisted to the durable store BEFORE the confirm keyboard is shown.
  assert.ok(/sendDurableDraftConfirm\(chatId, draft\)/.test(src), 'confirm-ready drafts persisted via sendDurableDraftConfirm')
  assert.ok(/draftClient\.persist\(\{/.test(src), 'persist writes the draft to the durable backend store')
  // The demo command is dev-gated and never marketed.
  assert.ok(/text === '\/draft_test_task'/.test(src), 'dev demo command exists')
  assert.ok(/\/draft_test_task[\s\S]{0,200}NODE_ENV === 'production'/.test(src), 'demo command is disabled in production')
})

test('bot.js does NOT register /draft_test_task in the public command menu', () => {
  const src = readBot(BOT)
  // It must not appear in the setMyCommands / COMMAND_MENU listing (only handled inline).
  assert.ok(!/\/draft_test_task —/.test(src), 'test command stays hidden from the menu')
})
