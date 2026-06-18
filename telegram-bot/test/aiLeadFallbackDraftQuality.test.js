'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — a paid AI call that understands enough commercial context
// must return a useful lead draft, not a generic "data insufficient" reply. Pure-module tests
// (mocked AI). Safety invariant unchanged: only a confirm-gated draft or a clarification — never
// a CRM write.

const {
  COPY,
  parseAiIntentResponse,
  evaluateAiIntent,
  runAiIntentFallback,
  classifyLeadQuality,
  gatherLeadContext,
  commercialSignalCount,
  renderAiLeadAnalysisCard,
} = require('../src/aiIntentFallback')
const { parseLeadText, extractNegatedFormatLabels } = require('../src/textToLead')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

const OBSERVED =
  'Мне переслали сообщение от клиента: "алин вроде хочет взять что-то для жизни не студию, чтобы рядом ' +
  'были школы и метро, деньги где-то восемь плюс-минус, номер 79991234567, лучше центр или около". ' +
  'Добавь её как потенциального покупателя и потом напомни связаться.'
// NB: a heavily-misspelled-but-commercial message ("Алинв хрчуeт снябю …") is now rescued into a
// low-confidence draft by AI-TYPO-TOLERANT-LEAD-DRAFT-1; the truly-insufficient case must be real
// gibberish with no real-estate signal.
const BROKEN = 'абра кадабра зеленый стол 555'

// Realistic backend response for the messy forward: a lead intent, but LOW confidence (which is
// exactly why the old code collapsed to "insufficient"). The fix rescues it via deterministic
// signals + displays the model's extracted context.
function observedAi(overrides = {}) {
  return {
    intent: 'create_lead',
    confidence: 0.5,
    language: 'ru',
    entities: { clientName: 'Алина', budget: 8000000, budgetRaw: 'около 8 млн', dealType: 'sale', purpose: 'для жизни', location: 'центр / около центра' },
    missingFields: ['phone'],
    summary: 'потенциальный покупатель',
    safety: { shouldCreateDraft: false, requiresConfirmation: true },
    ...overrides,
  }
}

// ── AC1/AC2/AC3 — the observed message → useful partial lead, NOT insufficient ──────────
test('AC1/AC2: observed message → useful_partial_lead draft (🧠 ИИ-анализ), not the insufficient reply', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(observedAi()), { originalText: OBSERVED })
  assert.equal(d.action, 'create_partial_lead_draft')
  assert.equal(d.reason, 'useful_partial_lead')
  assert.ok(d.message.includes('🧠') && d.message.includes('ИИ-анализ'), 'must carry the 🧠 ИИ-анализ label')
  assert.notEqual(d.message, COPY.lowConfidence)
  assert.ok(!d.message.includes('данных всё ещё недостаточно'), 'must NOT be the generic insufficient reply')
})

test('AC3: the draft preserves the commercial signals', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(observedAi()), { originalText: OBSERVED })
  const card = d.message
  assert.ok(card.includes('возможно Алина'), 'possible name')
  assert.ok(card.includes('+79991234567'), 'phone (deterministic)')
  assert.ok(/8 млн/.test(card), 'budget ~8 млн')
  assert.ok(card.includes('центр'), 'location center')
  assert.ok(card.includes('не студия'), 'negative format: not a studio')
  assert.ok(card.includes('метро') && card.includes('школы'), 'schools/metro preference')
  assert.ok(card.includes('Рекомендую'), 'next-action recommendation')
  // and the saved payload carries them too
  assert.equal(d.draft.payload.phone, '+79991234567')
  assert.equal(d.draft.payload.budget_max, 8000000)
  assert.deepEqual(d.draft.payload.negativeFormats, ['студия'])
})

test('AC4: missing fields are listed (not fatal)', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(observedAi()), { originalText: OBSERVED })
  assert.ok(d.message.includes('Не хватает:'))
  assert.ok(d.message.includes('точное имя'))
  assert.ok(d.message.includes('способ оплаты'))
})

test('rescue works even when the AI returns "unknown" — deterministic signals carry the lead', () => {
  const d = evaluateAiIntent(
    parseAiIntentResponse({ intent: 'unknown', confidence: 0.4, language: 'ru', entities: {}, missingFields: [], summary: 'x', safety: { shouldCreateDraft: false, requiresConfirmation: true } }),
    { originalText: OBSERVED },
  )
  assert.equal(d.action, 'create_partial_lead_draft')
  assert.ok(d.message.includes('+79991234567') && d.message.includes('не студия'))
})

// ── quality classification (req 1) ──────────────────────────────────────────────────────
test('classifyLeadQuality: complete / useful_partial / truly_insufficient', () => {
  const complete = gatherLeadContext({ aiEntities: { clientName: 'Анна', phone: '+79990001122' }, aiTrusted: true, text: 'x' })
  assert.equal(classifyLeadQuality(complete), 'complete_lead')

  const partial = gatherLeadContext({ aiEntities: {}, aiTrusted: false, text: OBSERVED })
  assert.equal(classifyLeadQuality(partial), 'useful_partial_lead')
  assert.ok(commercialSignalCount(partial) >= 2)

  const garbage = gatherLeadContext({ aiEntities: {}, aiTrusted: false, text: BROKEN })
  assert.equal(classifyLeadQuality(garbage), 'truly_insufficient')
})

// ── AC7 — truly broken text still gets the insufficient reply ───────────────────────────
test('AC7: truly broken text → truly_insufficient (generic AI-tried reply), no draft', () => {
  const d = evaluateAiIntent(
    parseAiIntentResponse({ intent: 'unknown', confidence: 0.3, language: 'ru', entities: {}, missingFields: [], summary: 'x', safety: { shouldCreateDraft: false, requiresConfirmation: true } }),
    { originalText: BROKEN },
  )
  assert.equal(d.action, 'clarify')
  assert.equal(d.message, COPY.lowConfidence)
})

// ── AC5/AC6 — lead aliases route to lead intake (deterministic) ─────────────────────────
test('AC6: "Создай лида Алина, бюджет 8 млн, центр, телефон 79991234567" → deterministic lead (name+phone)', () => {
  const r = parseLeadText('Создай лида Алина, хочет 8 млн, центр, телефон 79991234567')
  assert.ok(r && r.ok)
  assert.equal(r.fullName, 'Алина')
  assert.equal(r.phone, '+79991234567')
})

test('AC5: lead-create aliases + "потенциальный покупатель" are recognised as lead-ish (not null)', () => {
  for (const t of ['Создать лида', 'Создай лида', 'добавь лида', 'добавить лида', 'сохрани лида', 'внеси лида', 'добавь потенциального покупателя']) {
    assert.ok(parseLeadText(t), `"${t}" must be recognised as a lead`)
  }
})

test('AC8: clean structured lead is owned by the deterministic fast parser (⚡, name+phone)', () => {
  const r = parseLeadText('Создай клиента Алина, хочет 2-комнатную до 8 млн, телефон +79991234567, район центр')
  assert.ok(r && r.ok)
  assert.equal(r.fullName, 'Алина')
  assert.equal(r.phone, '+79991234567')
  assert.equal(r.propertyType, '2-комн')
  assert.equal(r.confidence, 'high')
})

test('negated format labels', () => {
  assert.deepEqual(extractNegatedFormatLabels('не студию'), ['студия'])
  assert.deepEqual(extractNegatedFormatLabels('не однушку и не студию'), ['однушка', 'студия'])
  assert.deepEqual(extractNegatedFormatLabels('двушка'), [])
})

// ── AC9 — orchestrator: partial draft path never writes to CRM ──────────────────────────
function makeHandlers() {
  const calls = { createLeadDraft: [], createPartialLeadDraft: [], sendClarification: [], crmWrite: [] }
  return {
    calls,
    createLeadDraft: async (payload, ctx) => calls.createLeadDraft.push({ payload, ctx }),
    createPartialLeadDraft: async (payload, ctx) => calls.createPartialLeadDraft.push({ payload, ctx }),
    sendClarification: async (m) => calls.sendClarification.push(m),
    recordAudit: () => {},
    crmCreate: async () => calls.crmWrite.push(true),
  }
}

test('AC9: observed message via orchestrator → createPartialLeadDraft, NO CRM write', async () => {
  const h = makeHandlers()
  const handled = await runAiIntentFallback({ text: OBSERVED, classify: async () => observedAi(), handlers: h })
  assert.equal(handled, true)
  assert.equal(h.calls.createPartialLeadDraft.length, 1, 'rich partial draft shown')
  assert.equal(h.calls.sendClarification.length, 0)
  assert.equal(h.calls.crmWrite.length, 0, 'no CRM write before confirmation')
  assert.ok(h.calls.createPartialLeadDraft[0].ctx.card.includes('🧠'))
})

test('broken text via orchestrator → clarification only, no draft, no write', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({
    text: BROKEN,
    classify: async () => ({ intent: 'unknown', confidence: 0.3, language: 'ru', entities: {}, missingFields: [], summary: 'x', safety: { shouldCreateDraft: false, requiresConfirmation: true } }),
    handlers: h,
  })
  assert.equal(h.calls.createPartialLeadDraft.length, 0)
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.deepEqual(h.calls.sendClarification, [COPY.lowConfidence])
  assert.equal(h.calls.crmWrite.length, 0)
})

// ── bot.js wiring source-scan ───────────────────────────────────────────────────────────
test('bot.js wires the partial-lead handler, the 3-button keyboard, and a cancel branch', () => {
  assert.ok(/createPartialLeadDraft:\s*async\s*\(payload,\s*\{\s*card\s*\}\)\s*=>/.test(BOT_SRC), 'createPartialLeadDraft handler wired')
  assert.ok(/aiLeadDraftKeyboard\(key\)/.test(BOT_SRC), 'partial draft uses aiLeadDraftKeyboard')
  assert.ok(/'✅ Создать лида'/.test(BOT_SRC) && /'❌ Отмена'/.test(BOT_SRC), 'buttons: ✅ Создать лида + ❌ Отмена')
  assert.ok(/if\s*\(value === 'cancel'\)/.test(BOT_SRC), 'cancel callback branch handled')
})
