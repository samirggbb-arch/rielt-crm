'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// PENDING-ACTION-NEW-MESSAGE-UX-1 — when a NEW actionable message arrives while a draft is waiting
// for a candidate/ambiguity selection, the bot offers a choice (cancel-old-and-process-new /
// return-to-old / leave-as-is) instead of hard-blocking. Pure helpers + bot.js wiring scan.

const {
  detectNewActionableIntent,
  pendingActionChoicePrompt,
  buildPendingActionChoiceKeyboard,
  parsePendingCallback,
  createConflictStore,
} = require('../src/pendingFlowGuard')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

// ── prompt + keyboard (reuse the safe, length-guarded `pending:` callbacks) ─────────────
test('choice prompt + 3-button keyboard with the task labels', () => {
  assert.equal(pendingActionChoicePrompt(), 'У вас есть незавершённое действие. Что сделать с новым сообщением?')
  const kb = buildPendingActionChoiceKeyboard('abc123')
  const rows = kb.reply_markup.inline_keyboard
  assert.deepEqual(rows.map((r) => r[0].text), [
    '❌ Отменить старое и разобрать новое',
    '✅ Вернуться к старому действию',
    '↩️ Оставить старое без изменений',
  ])
  assert.deepEqual(rows.map((r) => r[0].callback_data), [
    'pending:replace_confirm:abc123',
    'pending:replace_continue:abc123',
    'pending:replace_cancel:abc123',
  ])
})

test('choice keyboard callbacks resolve via the SAME parser as flow-replace (shared handler)', () => {
  const kb = buildPendingActionChoiceKeyboard('k1')
  for (const row of kb.reply_markup.inline_keyboard) {
    const p = parsePendingCallback(row[0].callback_data)
    assert.ok(p && p.ns === 'pending' && p.conflictId === 'k1')
  }
})

// ── gating: only a NEW actionable message triggers the prompt (not chatter) ─────────────
test('a new lead/task message is actionable (would trigger the prompt); chatter is not', () => {
  assert.ok(detectNewActionableIntent('Артур хочет снять 2к до 70 тысяч, телефон +79001112233'))
  assert.ok(detectNewActionableIntent('завтра в 12 позвонить Анне'))
  assert.equal(detectNewActionableIntent('ну что там'), null)
  assert.equal(detectNewActionableIntent('Привет'), null)
})

// ── the stored new message survives until chosen, and expires → "resend" ────────────────
test('new message stored in the TTL conflict store; one per chat; expiry → resend', () => {
  let t = 0
  const store = createConflictStore({ now: () => t, ttlMs: 1000, genId: (() => { let n = 0; return () => `k${++n}` })() })
  const c = store.set({ chatId: '7', pendingType: 'ambiguity', originalText: 'Артур +79001112233 снять 2к' })
  assert.equal(store.getByChat('7').originalText, 'Артур +79001112233 снять 2к')
  assert.equal(store.get(c.id).pendingType, 'ambiguity')
  t = 2000
  assert.equal(store.get(c.id), null, 'expired → handler asks the user to resend')
})

// ── bot.js wiring (source-scan; bot.js has no exports / is not require-safe) ─────────────
test('handleMessage offers the choice (not a hard block) for a new actionable message while ambiguity is pending', () => {
  // within the pendingAmbiguity branch, an actionable new message → store conflict + choice keyboard
  assert.ok(/hasPendingAmbiguity\(pendingDraft\)[\s\S]*?if \(detectNewActionableIntent\(text\)\)[\s\S]*?pendingType: 'ambiguity'[\s\S]*?buildPendingActionChoiceKeyboard\(conflict\.id\)/.test(BOT_SRC),
    'actionable new message → pending choice prompt')
  // non-actionable still re-shows the choose keyboard (no spam)
  assert.ok(/STATE_AWAIT_TEXT[\s\S]*?buildAmbiguousLinkingKeyboard\(\{ draftId: pendingDraft\.id/.test(BOT_SRC), 'chatter still re-shows the choose keyboard')
})

test('replace_confirm clears the OLD ambiguity draft, then replays the new message once', () => {
  assert.ok(/replace_confirm[\s\S]*?const oldAmbiguityDraftId = pendingAmbiguityByChat\.get\(chatId\)[\s\S]*?handleDraftCancel\(draftStore, oldAmbiguityDraftId\)[\s\S]*?pendingAmbiguityByChat\.delete\(chatId\)[\s\S]*?handleMessage\(\{ chat: \{ id:[\s\S]*?text: conflict\.originalText \}\)/.test(BOT_SRC),
    'cancel old ambiguity draft + delete pointer, then replay stored text through the router')
})

test('replace_continue keeps the old draft and re-shows its choose keyboard (no new processing)', () => {
  assert.ok(/replace_continue[\s\S]*?pendingAmbiguityByChat\.get\(chatId\)[\s\S]*?hasPendingAmbiguity\(keepDraft\)[\s\S]*?buildAmbiguousLinkingKeyboard\(\{ draftId: keepDraft\.id/.test(BOT_SRC),
    'return-to-old re-shows the existing choose buttons')
  // replace_continue must NOT replay the new message
  const continueIdx = BOT_SRC.indexOf("parsed.action === 'replace_continue'")
  const cancelIdx = BOT_SRC.indexOf("// replace_cancel")
  const slice = BOT_SRC.slice(continueIdx, cancelIdx)
  assert.ok(!/handleMessage\(/.test(slice), 'replace_continue does not process the new message')
})

test('explicit ❌ Отмена (link:cancel) still cancels the old draft (unchanged)', () => {
  assert.ok(/sel\.action === 'cancel'[\s\S]*?handleDraftCancel\(draftStore, sel\.draftId\)[\s\S]*?pendingAmbiguityByChat\.delete\(chatId\)/.test(BOT_SRC),
    'existing ambiguity cancel path preserved')
})

test('expired/missing stored message → ask to resend (no crash, no write)', () => {
  assert.ok(/const conflict = pendingConflicts\.get\(parsed\.conflictId\)[\s\S]*?if \(!conflict\)[\s\S]*?Отправьте запрос заново/.test(BOT_SRC),
    'missing/expired conflict → resend prompt')
})
