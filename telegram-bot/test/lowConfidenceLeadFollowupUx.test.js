'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — a phone/name/district/term message patches the ACTIVE
// low-confidence AI lead draft (deterministic, no AI call, no CRM write); a NEW actionable message
// triggers the pending-action conflict UX. Pure helpers + bot.js wiring source-scan.

const {
  extractFollowupFields,
  hasAnyFollowupField,
  applyFollowupToPayload,
  computeFollowupMissing,
  renderFollowupCard,
  followupMissingPrompt,
  extractRentTermMonths,
} = require('../src/leadDraftFollowup')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

// The low-confidence draft a typo lead produces (as stored in aiLeadStates.parsed).
function baseDraft() {
  return {
    name: 'Алинв', phone: null, budget_max: 64000, budgetRaw: '64 000 ₽/мес',
    dealType: 'rent', rooms: 3, district: null, negativeFormats: ['студия'],
    property: 'квартиру', lowConfidence: true, quality: 'typo_low_confidence_lead',
  }
}

// ── field extraction ────────────────────────────────────────────────────────────────────
test('extractFollowupFields: phone-only / name-only / district+term', () => {
  const ph = extractFollowupFields('+7 999 155 1234')
  assert.equal(ph.phone, '+79991551234')
  assert.equal(ph.fullName, null)

  const nm = extractFollowupFields('Алина')
  assert.equal(nm.fullName, 'Алина')
  assert.equal(nm.phone, null)

  const dt = extractFollowupFields('район центр, на 11 месяцев')
  assert.ok(/центр/.test(dt.location))
  assert.equal(dt.termMonths, 11)
  assert.equal(dt.fullName, null) // "центр" lowercase → not a name
})

test('extractRentTermMonths: months / год / полгода', () => {
  assert.equal(extractRentTermMonths('на 11 месяцев'), 11)
  assert.equal(extractRentTermMonths('6 мес'), 6)
  assert.equal(extractRentTermMonths('на год'), 12)
  assert.equal(extractRentTermMonths('просто текст'), null)
})

// ── AC1 — patch by phone-only; missing excludes phone ───────────────────────────────────
test('AC1: phone-only patches the draft; phone leaves the missing list', () => {
  const p = applyFollowupToPayload(baseDraft(), extractFollowupFields('+7 999 155 1234'))
  assert.equal(p.phone, '+79991551234')
  const missing = computeFollowupMissing(p)
  assert.ok(!missing.includes('телефон'))
  const card = renderFollowupCard(p)
  assert.ok(card.includes('Телефон: +79991551234'))
  assert.ok(/Осталось уточнить:/.test(followupMissingPrompt(p)))
})

// ── AC2 — patch by name-only; exact name, no "по какому поводу", context kept ────────────
test('AC2: name-only upgrades "возможно Алинв" → "Алина", keeps request/budget/format', () => {
  let p = applyFollowupToPayload(baseDraft(), extractFollowupFields('+7 999 155 1234'))
  p = applyFollowupToPayload(p, extractFollowupFields('Алина'))
  const card = renderFollowupCard(p)
  assert.ok(card.includes('Клиент: Алина') && !card.includes('возможно Алина'), 'exact name (no "возможно")')
  assert.ok(card.includes('арендатор'), 'request/type kept')
  assert.ok(/Бюджет:/.test(card) && /64 000/.test(card), 'budget kept')
  assert.ok(/Формат:/.test(card) && /3-комн/.test(card), 'format kept')
  assert.ok(!/по какому поводу|Как зовут/.test(card), 'never asks for already-known reason/name')
  assert.ok(!computeFollowupMissing(p).includes('точное имя'))
})

// ── AC3 — patch by district + rent term → ready ─────────────────────────────────────────
test('AC3/AC4: district+term complete the draft; original context preserved', () => {
  let p = baseDraft()
  for (const t of ['+7 999 155 1234', 'Алина', 'район центр, на 11 месяцев']) p = applyFollowupToPayload(p, extractFollowupFields(t))
  assert.ok(/центр/.test(p.district))
  assert.equal(p.rentTermMonths, 11)
  assert.deepEqual(computeFollowupMissing(p), []) // nothing important missing
  assert.ok(/Проверьте и подтвердите/.test(followupMissingPrompt(p)))
  // AC4 — preserved original context
  assert.equal(p.dealType, 'rent')
  assert.equal(p.rooms, 3)
  assert.equal(p.budget_max, 64000)
})

// ── AC5/AC6 — asks only remaining fields; never generic reason question ──────────────────
test('AC5/AC6: missing list shrinks to remaining fields only', () => {
  const p0 = baseDraft()
  assert.deepEqual(computeFollowupMissing(p0), ['телефон', 'точное имя', 'район', 'срок аренды'])
  const p1 = applyFollowupToPayload(p0, extractFollowupFields('+79991551234'))
  assert.deepEqual(computeFollowupMissing(p1), ['точное имя', 'район', 'срок аренды'])
})

// ── AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — AI source preserved, no ⚡ downgrade ──
test('patched card stays "🧠 ИИ-анализ заявки · дополнено вручную" (never ⚡); keeps source + confidence', () => {
  let p = baseDraft()
  p = applyFollowupToPayload(p, extractFollowupFields('+7 999 155 1234'))
  p = applyFollowupToPayload(p, extractFollowupFields('Алина'))
  const card = renderFollowupCard(p)
  assert.ok(card.includes('🧠') && card.includes('ИИ-анализ заявки') && card.includes('дополнено вручную'))
  assert.ok(!card.includes('⚡') && !card.includes('Быстрый разбор'), 'never downgraded to ⚡')
  assert.ok(!/скопированное сообщение/.test(card), 'no misleading forwarded-source label')
  assert.ok(card.includes('Источник: ИИ-разбор кривого сообщения + ручное уточнение'))
  assert.ok(card.includes('Уверенность: средняя'))
  assert.ok(card.includes('Локация: не указана')) // shown even when missing
})

test('applyFollowupToPayload preserves AI origin flags', () => {
  const p = applyFollowupToPayload(baseDraft(), extractFollowupFields('+79991551234'))
  assert.equal(p.parserSource, 'ai')
  assert.equal(p.manuallyCompleted, true)
  assert.equal(p.originalSource, 'ai_low_confidence')
})

// ── bot.js: low-conf lead keyboard has "🧠 Улучшить ИИ"; ai:enrich keeps the draft, no write ──
test('bot.js: aiLeadDraftKeyboard exposes Создать лида / Улучшить ИИ / Изменить / Отмена', () => {
  assert.ok(/'✅ Создать лида', callback_data: `ai:\$\{key\}:save`/.test(BOT_SRC))
  assert.ok(/'🧠 Улучшить ИИ', callback_data: `ai:\$\{key\}:enrich`/.test(BOT_SRC))
  assert.ok(/'✏️ Изменить', callback_data: `ai:\$\{key\}:edit`/.test(BOT_SRC) && /'❌ Отмена', callback_data: `ai:\$\{key\}:cancel`/.test(BOT_SRC))
  assert.ok(!/'✅ Создать', callback_data: `ai:/.test(BOT_SRC), 'lead card avoids the generic ✅ Создать')
})

test('bot.js: ai:enrich branch calls enrich route, keeps draft, no CRM write', () => {
  const idx = BOT_SRC.indexOf("if (value === 'enrich')")
  const end = BOT_SRC.indexOf("if (value === 'edit')", idx)
  const slice = BOT_SRC.slice(idx, end)
  assert.ok(idx > 0 && end > idx, 'ai enrich branch present')
  assert.ok(/\/telegram\/bot\/enrich-lead/.test(slice) && /messageFromEnrichOutcome\(/.test(slice), 'real enrich call + status-aware mapping')
  assert.ok(!/aiLeadStates\.delete|activeLeadDraftByChat\.delete/.test(slice), 'draft kept (not deleted) on enrich')
  assert.ok(!/parsed-leads|method:\s*'POST'\s*,\s*body:[\s\S]*?\/bot\/leads/.test(slice), 'no CRM write')
})

// ── no fabrication / no AI / no write in the helper module ──────────────────────────────
test('module is pure: no network/crm/provider/env, no AI label fabrication', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'leadDraftFollowup.js'), 'utf8')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src) && !/process\.env/.test(src))
  assert.ok(!/anthropic|claude|spendAiCredits|classify-intent|enrich-lead|assistant/i.test(src), 'no AI call / ledger')
})

// ── bot.js wiring (source-scan) ─────────────────────────────────────────────────────────
test('bot.js: follow-up interceptor patches active low-conf draft; new intent → conflict UX', () => {
  // interceptor present, runs on an active low-confidence draft
  assert.ok(/activeLeadDraftByChat\.get\(chatId\)/.test(BOT_SRC) && /activeLead\.lowconf/.test(BOT_SRC), 'checks active low-conf draft')
  // new actionable (incl. property/match/assistant) → pending-action conflict UX
  assert.ok(/const isNewActionable =[\s\S]*?detectNewActionableIntent\(text\)[\s\S]*?parsePropertyText\(text\)[\s\S]*?parseMatchIntent\(text\)[\s\S]*?parseAssistantQuestion\(text\)/.test(BOT_SRC), 'new intent detection incl. property/match/assistant')
  assert.ok(/pendingType: 'lead_followup'[\s\S]*?buildPendingActionChoiceKeyboard\(conflict\.id\)/.test(BOT_SRC), 'new intent → conflict choice prompt')
  // follow-up patch path: extract → apply → re-render → keep confirm buttons; NO crm write here
  assert.ok(/hasAnyFollowupField\(fields\)[\s\S]*?applyFollowupToPayload\(activeLead\.parsed, fields\)[\s\S]*?renderFollowupCard\(updated\)[\s\S]*?aiLeadDraftKeyboard\(activeLeadKey\)/.test(BOT_SRC), 'patch + re-render + same buttons')
  // mark draft as low-conf + register the per-chat pointer at creation
  assert.ok(/aiLeadStates\.set\(key, \{ chatId, rawText, parsed, lowconf: true \}\)[\s\S]*?activeLeadDraftByChat\.set\(chatId, key\)/.test(BOT_SRC), 'partial draft marked low-conf + pointer set')
  // save/edit/cancel clear the pointer; replace_confirm drops the active draft
  assert.ok(/activeLeadDraftByChat\.get\(chatId\) === dealId\) activeLeadDraftByChat\.delete\(chatId\)/.test(BOT_SRC), 'pointer cleared on save/edit/cancel')
  assert.ok(/const oldLeadKey = activeLeadDraftByChat\.get\(chatId\)[\s\S]*?aiLeadStates\.delete\(oldLeadKey\)/.test(BOT_SRC), 'replace_confirm drops the active low-conf draft')
})

test('bot.js: follow-up interceptor does no CRM write (patch only; save stays behind ✅)', () => {
  const idx = BOT_SRC.indexOf('LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — if a low-confidence AI lead draft is active')
  const end = BOT_SRC.indexOf('TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — strict single-owner', idx)
  const slice = BOT_SRC.slice(idx, end)
  assert.ok(idx > 0 && end > idx, 'interceptor block located')
  assert.ok(!/method:\s*'POST'/.test(slice) && !/\/telegram\/bot\/(leads|parsed-leads|tasks)/.test(slice), 'no CRM write in the follow-up patch path')
})
