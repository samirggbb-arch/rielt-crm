'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-TYPO-TOLERANT-LEAD-DRAFT-1 — the AI fallback turns a heavily misspelled but commercially
// meaningful message into a tentative LOW-confidence draft; truly meaningless text still gets the
// generic insufficient reply. The DETERMINISTIC parser must stay strict (no guessing from typos).

const {
  COPY,
  parseAiIntentResponse,
  evaluateAiIntent,
  runAiIntentFallback,
  detectTypoLeadHints,
  renderLowConfidenceLeadCard,
} = require('../src/aiIntentFallback')
const { parseLeadText } = require('../src/textToLead')

const GARBLED = 'Алинв хрчуeт снябю квадрати тпи команты бюдхет 64к'
const GIBBERISH = 'абра кадабра зеленый стол 555'
const CLEAN = 'Создай клиента Алина, хочет 2-комнатную до 8 млн, телефон +79991234567, район центр'

// The backend AI realistically returns unknown/low-confidence for garbled text (that is exactly
// why the old code replied "insufficient"). The bot rescues it via fuzzy real-estate detection.
const AI_UNKNOWN = { intent: 'unknown', confidence: 0.3, language: 'ru', entities: {}, missingFields: [], summary: 'x', safety: { shouldCreateDraft: false, requiresConfirmation: true } }

// ── AC1/AC2 — garbled message → low-confidence 🧠 draft with the interpreted fields ─────
test('AC1: garbled commercial message → low-confidence 🧠 ИИ-анализ draft (not insufficient)', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(AI_UNKNOWN), { originalText: GARBLED })
  assert.equal(d.action, 'create_partial_lead_draft')
  assert.equal(d.reason, 'typo_low_confidence_lead')
  assert.ok(d.message.includes('🧠') && d.message.includes('ИИ-анализ'))
  assert.notEqual(d.message, COPY.lowConfidence)
})

test('AC2: the draft carries the interpreted (tentative) fields + low-confidence notice', () => {
  const card = evaluateAiIntent(parseAiIntentResponse(AI_UNKNOWN), { originalText: GARBLED }).message
  assert.ok(/возможно Алинв/.test(card), 'possible name (tentative)')
  assert.ok(card.includes('арендатор'), 'rental intent / арендатор')
  assert.ok(/снять кварти/.test(card), 'apartment rental request')
  assert.ok(card.includes('3-комн'), 'possible 3-room format')
  assert.ok(/64 000/.test(card), 'possible budget 64 000')
  assert.ok(card.includes('Телефон: не указан'), 'phone shown as missing (req 4/5)')
  assert.ok(card.includes('Уверенность: низкая'), 'confidence display (req 7)')
  assert.ok(card.includes('Не хватает:') && card.includes('телефон'), 'missing fields listed')
  assert.ok(card.includes('Рекомендую'), 'recommendation')
})

test('rescue also fires when the AI returns a low-confidence create_lead (still typo path)', () => {
  const d = evaluateAiIntent(
    parseAiIntentResponse({ ...AI_UNKNOWN, intent: 'create_lead', confidence: 0.4 }),
    { originalText: GARBLED },
  )
  assert.equal(d.action, 'create_partial_lead_draft')
  assert.ok(d.message.includes('Уверенность: низкая'))
})

// ── AC3 — true gibberish stays insufficient ─────────────────────────────────────────────
test('AC3: meaningless text (no real-estate signal) → generic insufficient reply, no draft', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(AI_UNKNOWN), { originalText: GIBBERISH })
  assert.equal(d.action, 'clarify')
  assert.equal(d.message, COPY.lowConfidence)
})

// ── detectTypoLeadHints unit coverage ───────────────────────────────────────────────────
test('detectTypoLeadHints: garbled lead → hints (≥2 categories); gibberish/empty → null', () => {
  const h = detectTypoLeadHints(GARBLED)
  assert.ok(h)
  assert.equal(h.dealType, 'rent')
  assert.equal(h.rooms, 3)
  assert.equal(h.budget, 64000)
  assert.ok(h.categories.length >= 2)
  assert.equal(detectTypoLeadHints(GIBBERISH), null)
  assert.equal(detectTypoLeadHints(''), null)
  assert.equal(detectTypoLeadHints('спасибо, до свидания, хорошего дня'), null)
})

// ── the deterministic parser must NOT become overconfident on typo garbage ──────────────
test('deterministic parser stays strict: garbled text → null (no fast-parser guessing)', () => {
  assert.equal(parseLeadText(GARBLED), null)
  assert.equal(parseLeadText(GIBBERISH), null)
})

// ── AC4 — clean lead still fast-parses deterministically ────────────────────────────────
test('AC4: clean structured lead → deterministic fast parse (name+phone, ⚡)', () => {
  const r = parseLeadText(CLEAN)
  assert.ok(r && r.ok)
  assert.equal(r.fullName, 'Алина')
  assert.equal(r.phone, '+79991234567')
  assert.equal(r.confidence, 'high')
})

// ── AC7 — orchestrator: low-confidence draft, NO CRM write before confirmation ──────────
function makeHandlers() {
  const calls = { createPartialLeadDraft: [], createLeadDraft: [], sendClarification: [], crmWrite: [] }
  return {
    calls,
    createLeadDraft: async (p, c) => calls.createLeadDraft.push({ p, c }),
    createPartialLeadDraft: async (p, c) => calls.createPartialLeadDraft.push({ p, c }),
    sendClarification: async (m) => calls.sendClarification.push(m),
    recordAudit: () => {},
    crmCreate: async () => calls.crmWrite.push(true),
  }
}

test('AC7: garbled message via orchestrator → createPartialLeadDraft, NO CRM write', async () => {
  const h = makeHandlers()
  const handled = await runAiIntentFallback({ text: GARBLED, classify: async () => AI_UNKNOWN, handlers: h })
  assert.equal(handled, true)
  assert.equal(h.calls.createPartialLeadDraft.length, 1)
  assert.equal(h.calls.sendClarification.length, 0)
  assert.equal(h.calls.crmWrite.length, 0, 'no CRM write before confirmation')
  assert.ok(h.calls.createPartialLeadDraft[0].c.card.includes('🧠'))
})

test('gibberish via orchestrator → clarification only, no draft, no write', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({ text: GIBBERISH, classify: async () => AI_UNKNOWN, handlers: h })
  assert.equal(h.calls.createPartialLeadDraft.length, 0)
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.deepEqual(h.calls.sendClarification, [COPY.lowConfidence])
  assert.equal(h.calls.crmWrite.length, 0)
})

// ── label honesty + render shape ────────────────────────────────────────────────────────
test('renderLowConfidenceLeadCard: buy vs rent wording', () => {
  const buy = renderLowConfidenceLeadCard({ dealType: 'sale', property: 'квартиру', budget: 8000000, lowConfidence: true })
  assert.ok(buy.includes('на покупку') && buy.includes('купить квартиру') && buy.includes('покупатель'))
})
