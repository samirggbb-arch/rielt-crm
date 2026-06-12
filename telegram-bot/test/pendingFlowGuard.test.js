'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — pure conflict-guard logic + conflict
// store + bot.js wiring scan. No network/provider/secrets.

const {
  detectNewActionableIntent,
  shouldAskReplacePendingFlow,
  summarizePendingFlow,
  reminderForPendingFlow,
  replacePromptText,
  buildReplacePendingKeyboard,
  parsePendingCallback,
  createConflictStore,
} = require('../src/pendingFlowGuard')

// ── New-intent detection (deterministic; uses the real parsers) ───────────────
test('detectNewActionableIntent recognizes lead / task / note / showing / update', () => {
  assert.equal(detectNewActionableIntent('Артур хочет снять 2к до 70 тысяч, телефон +79001112233').owner, 'lead')
  assert.equal(detectNewActionableIntent('завтра в 12 позвонить Анне').owner, 'task')
  assert.equal(detectNewActionableIntent('заметка по Анне: любит центр').owner, 'note')
  assert.equal(detectNewActionableIntent('завтра в 15 показ Анне на Чистопольской').owner, 'showing')
  assert.equal(detectNewActionableIntent('у Анны бюджет теперь 8 млн').owner, 'update_client')
})

test('detectNewActionableIntent ignores chatter, commands, and bare date answers', () => {
  assert.equal(detectNewActionableIntent('Привет'), null)
  assert.equal(detectNewActionableIntent('/start'), null)
  assert.equal(detectNewActionableIntent('15.05 19:30'), null) // a date answer is not a new intent
  assert.equal(detectNewActionableIntent(''), null)
})

// ── Replace decision (isClarification injected by the caller) ─────────────────
const showing = { type: 'showing' }
const isDate = (text) => /\d{1,2}[.:]\d/.test(text) // stand-in for parseShowingDate

test('valid date clarification → NO replace prompt (flow continues)', () => {
  assert.equal(shouldAskReplacePendingFlow('15.05 19:30', showing, isDate), false)
})

test('lead-like text during showing-date flow → replace prompt (no "Не понял дату")', () => {
  assert.equal(shouldAskReplacePendingFlow('Артур хочет снять 2к до 70к, +79001112233', showing, isDate), true)
})

test('chatter during pending flow → no prompt (falls through to existing flow)', () => {
  assert.equal(shouldAskReplacePendingFlow('ну что там', showing, isDate), false)
})

test('no pending flow → never prompts', () => {
  assert.equal(shouldAskReplacePendingFlow('Артур хочет снять, +79001112233', null, isDate), false)
})

// ── Copy ──────────────────────────────────────────────────────────────────────
test('Russian copy: summary, prompt, reminder', () => {
  assert.match(summarizePendingFlow('showing'), /показ/)
  assert.match(replacePromptText('showing'), /У вас уже есть незавершённое действие.*Отменить его и начать новое\?/)
  assert.match(reminderForPendingFlow('showing'), /дату и время показа/)
})

// ── Callbacks ───────────────────────────────────────────────────────────────
test('keyboard + callback round-trip; malformed rejected', () => {
  const kb = buildReplacePendingKeyboard('abc123')
  const datas = kb.reply_markup.inline_keyboard.flat().map((b) => b.callback_data)
  assert.deepEqual(datas, ['pending:replace_confirm:abc123', 'pending:replace_continue:abc123', 'pending:replace_cancel:abc123'])
  assert.deepEqual(parsePendingCallback('pending:replace_confirm:abc123'), { ns: 'pending', action: 'replace_confirm', conflictId: 'abc123' })
  assert.equal(parsePendingCallback('pending:bogus:abc123'), null)
  assert.equal(parsePendingCallback('other:replace_confirm:abc123'), null)
  assert.equal(parsePendingCallback('pending:replace_confirm:bad id!'), null)
})

// ── Conflict store ─────────────────────────────────────────────────────────────
function clock(start = 0) { let t = start; return { now: () => t, set: (v) => { t = v } } }

test('conflict store: set/get by id + chat; one active conflict per chat; expiry', () => {
  const c = clock(0)
  let n = 0
  const store = createConflictStore({ now: c.now, ttlMs: 1000, genId: () => `k${++n}` })
  const a = store.set({ chatId: '5', pendingType: 'showing', originalText: 'lead1', detectedOwner: 'lead' })
  assert.equal(store.get(a.id).originalText, 'lead1')
  assert.equal(store.getByChat('5').id, a.id)
  // A second conflict for the same chat replaces the first (no stacked prompts).
  const b = store.set({ chatId: '5', pendingType: 'showing', originalText: 'lead2' })
  assert.equal(store.get(a.id), null, 'old conflict removed')
  assert.equal(store.getByChat('5').id, b.id)
  // Expiry.
  c.set(2000)
  assert.equal(store.get(b.id), null, 'expired conflict not returned')
})

// ── bot.js wiring (source-scan) ───────────────────────────────────────────────
test('bot.js wires the pending-flow guard + replace/continue/cancel callbacks', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  // Guard runs in handleMessage before the pending branches consume the message.
  assert.ok(/getActivePendingFlow\(chatId\)/.test(src) && /shouldAskReplacePendingFlow\(text, pendingFlow, isClarificationForPending\)/.test(src), 'guard checks active pending + new intent')
  assert.ok(/buildReplacePendingKeyboard\(conflict\.id\)/.test(src), 'shows the replace/continue/cancel keyboard')
  const guardIdx = src.indexOf('shouldAskReplacePendingFlow(text, pendingFlow')
  const showingStepIdx = src.indexOf('await handleShowingStep(message)')
  assert.ok(guardIdx > 0 && showingStepIdx > guardIdx, 'guard runs BEFORE the showing-step branch consumes the message')
  // Callback handling.
  assert.ok(/if \(type === 'pending'\)/.test(src), 'pending callback branch present')
  assert.ok(/replace_confirm[\s\S]*?clearAllPendingFlows\(chatId\)[\s\S]*?handleMessage\(\{ chat: \{ id:[\s\S]*?text: conflict\.originalText \}\)/.test(src), 'replace_confirm cancels old flow + replays new text through the router')
  assert.ok(/replace_continue[\s\S]*?reminderForPendingFlow\(conflict\.pendingType\)/.test(src), 'replace_continue reminds expected input')
  assert.ok(/оставил прошлое действие без изменений/.test(src), 'replace_cancel keeps the pending flow, no new processing')
})

test('guard module references no provider/ledger/secret', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'pendingFlowGuard.js'), 'utf8')
  for (const banned of ['anthropic', 'openai', 'claude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'fetch(', 'TELEGRAM_BOT_TOKEN']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `must not reference ${banned}`)
  }
})
