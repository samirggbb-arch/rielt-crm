'use strict'

// TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — visible processing labels (⚡ fast-parse / 🧠 AI),
// the "🧠 Улучшить ИИ" button on fast-parsed drafts, strict labeling, and the "AI tried" copy.

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const { renderCreateLeadPreview } = require('../src/leadIntent')
const { renderCreateTaskPreview } = require('../src/taskIntent')
const { draftConfirmKeyboard, parseDraftCallback, DRAFT_CALLBACK_ACTIONS } = require('../src/draftActions')

const BOT = (rel) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf8')

test('lead preview: deterministic → ⚡, AI → 🧠, unknown → no processing label (strict)', () => {
  const det = renderCreateLeadPreview({ fullName: 'Алина', phone: '+79990000000', parserSource: 'deterministic' })
  assert.ok(det.includes('⚡') && det.includes('Быстрый разбор'), 'deterministic = ⚡ Быстрый разбор')
  assert.ok(!det.includes('🧠'), 'deterministic is never labelled AI')

  const ai = renderCreateLeadPreview({ fullName: 'Алина', phone: '+79990000000', parserSource: 'ai' })
  assert.ok(ai.includes('🧠') && ai.includes('ИИ-анализ'), 'ai = 🧠 ИИ-анализ')
  assert.ok(!ai.includes('⚡'), 'ai is never labelled fast-parse')

  const none = renderCreateLeadPreview({ fullName: 'Алина', phone: '+79990000000' })
  assert.ok(!none.includes('⚡') && !none.includes('🧠'), 'unknown source → no processing label (no mislabeling)')
  assert.ok(none.includes('Создать лида?'), 'falls back to the original header')
})

test('task preview carries the same strict label', () => {
  assert.ok(renderCreateTaskPreview({ title: 'Позвонить', parserSource: 'deterministic' }).includes('⚡'))
  assert.ok(renderCreateTaskPreview({ title: 'Позвонить', parserSource: 'ai' }).includes('🧠'))
  assert.ok(!renderCreateTaskPreview({ title: 'Позвонить' }).includes('🧠'))
})

test('confirm keyboard shows "🧠 Улучшить ИИ" only when showEnrich (fast-parsed drafts)', () => {
  const flat = (kb) => kb.reply_markup.inline_keyboard.flat()
  const withEnrich = flat(draftConfirmKeyboard('d1', { showEnrich: true }))
  assert.ok(withEnrich.some((b) => b.text === '🧠 Улучшить ИИ'), 'enrich button present')
  assert.ok(withEnrich.some((b) => b.text === '✅ Создать') && withEnrich.some((b) => b.text === '❌ Отмена'), 'keeps confirm/cancel')
  const withoutEnrich = flat(draftConfirmKeyboard('d1'))
  assert.ok(!withoutEnrich.some((b) => b.text === '🧠 Улучшить ИИ'), 'AI drafts omit the enrich button')
  // the enrich callback_data parses and is in the allowlist
  assert.ok(DRAFT_CALLBACK_ACTIONS.includes('enrich'))
  const cb = withEnrich.find((b) => b.text === '🧠 Улучшить ИИ').callback_data
  assert.deepEqual(parseDraftCallback(cb), { ns: 'draft', action: 'enrich', draftId: 'd1' })
})

test('AI-tried low-confidence copy mentions ИИ (not a bare "не понял")', () => {
  const src = BOT('aiIntentFallback.js')
  const copyBlock = src.match(/lowConfidence:[\s\S]*?,\n  unsupportedIntent/)?.[0] ?? ''
  assert.ok(/попробовал разобрать сообщение через ИИ/.test(copyBlock), 'says AI was tried')
  assert.ok(/Создать лида|Создать задачу|Создать показ/.test(copyBlock), 'offers concrete next actions')
})

test('enrich action is an honest placeholder — no AI call / no ledger / no CRM write', () => {
  const src = BOT('bot.js')
  // isolate the enrich branch in handleCallback
  const branch = src.match(/parsed\.action === 'enrich'\)[\s\S]*?\} else \{/)?.[0] ?? ''
  assert.ok(branch.length > 0, 'enrich branch present')
  assert.ok(/подключим следующим шагом/.test(branch), 'honest "coming next" message')
  assert.ok(!/draftClient\.confirm|crm\(|spendAiCredits|recordVoiceTranscriptionUsage/.test(branch), 'no CRM write / no provider / no ledger in enrich v1')
})
