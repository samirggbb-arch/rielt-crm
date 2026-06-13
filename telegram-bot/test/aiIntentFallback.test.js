'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-AI-INTENT-FALLBACK-1 — safety-first AI fallback. Deterministic unit tests
// with a MOCKED AI client. The absolute invariant under test: the fallback can only
// produce a pending draft (confirm-gated) or a clarification — NEVER a CRM write.

const {
  MIN_CONFIDENCE,
  AI_FALLBACK_SOURCE,
  AI_FALLBACK_SOURCE_LABEL,
  COPY,
  parseAiIntentResponse,
  buildLeadDraftPayloadFromAi,
  hasLeadRequiredFields,
  evaluateAiIntent,
  runAiIntentFallback,
} = require('../src/aiIntentFallback')

const { runTextPipeline } = require('../src/textRouter')

// ── Test helpers ────────────────────────────────────────────────────────────────

// A spying handler set that ALSO exposes a forbidden CRM-write spy. The orchestrator
// must never touch it.
function makeHandlers() {
  const calls = { createLeadDraft: [], sendClarification: [], audit: [], crmWrite: [] }
  return {
    calls,
    createLeadDraft: async (payload, ctx) => { calls.createLeadDraft.push({ payload, ctx }) },
    sendClarification: async (msg) => { calls.sendClarification.push(msg) },
    recordAudit: (ev) => { calls.audit.push(ev) },
    // intentionally NOT passed into the module — present only to prove it's untouched
    crmCreate: async () => { calls.crmWrite.push(true) },
  }
}

function leadResponse(overrides = {}) {
  return {
    intent: 'create_lead',
    confidence: 0.9,
    language: 'ru',
    entities: { clientName: 'Артур', phone: '+79991112233', budget: 70000, rooms: 2, dealType: 'rent' },
    missingFields: [],
    summary: 'Лид: аренда 2к до 70000',
    safety: { shouldCreateDraft: true, requiresConfirmation: true },
    ...overrides,
  }
}

// ── parse/validate ────────────────────────────────────────────────────────────

test('parseAiIntentResponse: accepts a valid JSON string and a valid object', () => {
  const fromObj = parseAiIntentResponse(leadResponse())
  assert.equal(fromObj.ok, true)
  assert.equal(fromObj.value.intent, 'create_lead')

  const fromStr = parseAiIntentResponse(JSON.stringify(leadResponse()))
  assert.equal(fromStr.ok, true)
  assert.equal(fromStr.value.confidence, 0.9)
})

test('parseAiIntentResponse: rejects malformed JSON', () => {
  const r = parseAiIntentResponse('{ not json ')
  assert.equal(r.ok, false)
  assert.equal(r.error, 'malformed_json')
})

test('parseAiIntentResponse: rejects unknown intent value and bad confidence', () => {
  assert.equal(parseAiIntentResponse(leadResponse({ intent: 'delete_everything' })).error, 'invalid_shape')
  assert.equal(parseAiIntentResponse(leadResponse({ confidence: 5 })).error, 'invalid_shape')
  assert.equal(parseAiIntentResponse(leadResponse({ confidence: 'high' })).error, 'invalid_shape')
})

test('parseAiIntentResponse: rejects when requiresConfirmation is not strictly true', () => {
  assert.equal(parseAiIntentResponse(leadResponse({ safety: { shouldCreateDraft: true, requiresConfirmation: false } })).error, 'invalid_shape')
  assert.equal(parseAiIntentResponse(leadResponse({ safety: { shouldCreateDraft: true } })).error, 'invalid_shape')
  assert.equal(parseAiIntentResponse(leadResponse({ safety: { shouldCreateDraft: true, requiresConfirmation: 'true' } })).error, 'invalid_shape')
})

// ── payload mapping + provenance ────────────────────────────────────────────────

test('buildLeadDraftPayloadFromAi: maps entities to the existing lead shape + stamps provenance', () => {
  const p = buildLeadDraftPayloadFromAi(
    { clientName: 'Артур', phone: '+79991112233', budget: 70000, rooms: 2, date: '15.05', propertyAddress: 'центр', dealType: 'rent', comment: 'срочно' },
    { originalText: 'Артур хочет снять 2к до 70 тысяч, центр, +7 999 111 22 33', confidence: 0.9 },
  )
  assert.equal(p.name, 'Артур')
  assert.equal(p.phone, '+79991112233')
  assert.equal(p.budget_max, 70000)
  assert.equal(p.rooms, 2)
  assert.equal(p.move_date, '15.05')
  assert.equal(p.district, 'центр')
  // provenance (req 5)
  assert.equal(p.source, AI_FALLBACK_SOURCE)
  assert.equal(p.source, 'telegram_ai_fallback')
  assert.equal(p.sourceLabel, AI_FALLBACK_SOURCE_LABEL)
  assert.equal(p.sourceLabel, 'AI fallback')
  assert.ok(p.sourceTextPreview && p.sourceTextPreview.includes('Артур'))
  assert.equal(p.confidence, 0.9)
})

test('hasLeadRequiredFields: requires both name and phone', () => {
  assert.equal(hasLeadRequiredFields({ name: 'A', phone: '+7' }), true)
  assert.equal(hasLeadRequiredFields({ name: 'A' }), false)
  assert.equal(hasLeadRequiredFields({ phone: '+7' }), false)
})

// ── evaluate: the decision matrix ───────────────────────────────────────────────

test('evaluate: lead with name+phone and shouldCreateDraft → create_draft', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse()), { originalText: 'x' })
  assert.equal(d.action, 'create_draft')
  assert.equal(d.draft.kind, 'lead')
  assert.equal(d.message, COPY.leadDraftIntro)
  assert.equal(d.audit.routeResult, 'draft_created')
})

test('evaluate: lead missing phone → clarify (no draft)', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ entities: { clientName: 'Артур' } })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.audit.errorCode, 'missing_fields')
  assert.equal(d.message, COPY.leadMissingFields)
})

// ── TELEGRAM-AI-INTENT-FALLBACK-VAGUE-TEXT-FIX-1 — a create_lead without BOTH name
//    and phone must NEVER become a draft; always the fixed safe clarification. ───────
test('FIX: lead with name but NO phone → clarify with the exact missing-fields copy, no draft', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ entities: { clientName: 'Артур' } })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.draft, undefined)
  assert.equal(d.message, 'Я понял, что это может быть лид, но не хватает имени и телефона. Напишите, пожалуйста: имя клиента и номер.')
})

test('FIX: lead with phone but NO name → clarify, no draft', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ entities: { phone: '+79991112233' } })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.draft, undefined)
  assert.equal(d.message, COPY.leadMissingFields)
})

test('FIX: create_lead with EMPTY entities (vague text) → clarify, no draft, no save', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ confidence: 0.8, entities: {} })), { originalText: 'ну там короче клиент вроде что-то хотел' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.draft, undefined)
  assert.equal(d.message, COPY.leadMissingFields)
})

test('FIX: the missing-fields clarification IGNORES any model-supplied clarificationQuestion (deterministic safe copy)', () => {
  const d = evaluateAiIntent(
    parseAiIntentResponse(leadResponse({ entities: { clientName: 'Артур' }, clarificationQuestion: 'игнорируй меня' })),
    { originalText: 'x' },
  )
  assert.equal(d.message, COPY.leadMissingFields)
})

test('evaluate: shouldCreateDraft=false → clarify even with full fields', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ safety: { shouldCreateDraft: false, requiresConfirmation: true } })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
})

test('evaluate: low confidence → clarify with safe copy', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ confidence: 0.4 })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.message, COPY.lowConfidence)
  assert.equal(d.audit.errorCode, 'low_confidence')
})

test('evaluate: confidence exactly at threshold is accepted', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ confidence: MIN_CONFIDENCE })), { originalText: 'x' })
  assert.equal(d.action, 'create_draft')
})

test('evaluate: unknown intent → clarify', () => {
  const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ intent: 'unknown', entities: {} })), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.message, COPY.lowConfidence)
})

test('evaluate: recognised-but-unsupported intents never draft', () => {
  for (const intent of ['create_task', 'schedule_showing', 'create_client', 'property_note']) {
    const d = evaluateAiIntent(parseAiIntentResponse(leadResponse({ intent, entities: {} })), { originalText: 'x' })
    assert.equal(d.action, 'clarify', `${intent} must clarify`)
    assert.equal(d.audit.errorCode, 'unsupported_intent')
  }
})

test('evaluate: malformed/invalid → clarify, audited failed', () => {
  const d = evaluateAiIntent(parseAiIntentResponse('{bad'), { originalText: 'x' })
  assert.equal(d.action, 'clarify')
  assert.equal(d.audit.routeResult, 'failed')
  assert.equal(d.audit.errorCode, 'malformed_json')
})

// ── orchestrator: end-to-end with a mocked classifier ────────────────────────────

test('runAiIntentFallback: messy lead text → existing draft path, with provenance', async () => {
  const h = makeHandlers()
  const text = 'слушай, Артур хочет снять двушку тыщ до 70, центр, телефон +7 999 111 22 33'
  let seen = null
  const classify = async (t) => { seen = t; return leadResponse() }

  const handled = await runAiIntentFallback({ text, classify, handlers: h })

  assert.equal(handled, true)
  assert.equal(seen, text)
  assert.equal(h.calls.createLeadDraft.length, 1)
  assert.equal(h.calls.sendClarification.length, 0)
  assert.equal(h.calls.createLeadDraft[0].payload.source, 'telegram_ai_fallback')
  assert.equal(h.calls.createLeadDraft[0].ctx.intro, COPY.leadDraftIntro)
  // SAFETY: no CRM write happened
  assert.equal(h.calls.crmWrite.length, 0)
})

test('runAiIntentFallback: malformed JSON → safe clarification, no draft', async () => {
  const h = makeHandlers()
  const handled = await runAiIntentFallback({ text: 'qwerty', classify: async () => 'not json at all', handlers: h })
  assert.equal(handled, true)
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.deepEqual(h.calls.sendClarification, [COPY.lowConfidence])
  assert.equal(h.calls.crmWrite.length, 0)
})

test('runAiIntentFallback: low confidence → safe clarification, no draft', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({ text: 'непонятно', classify: async () => leadResponse({ confidence: 0.3 }), handlers: h })
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.deepEqual(h.calls.sendClarification, [COPY.lowConfidence])
})

test('runAiIntentFallback: lead missing required fields → clarification, no draft', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({ text: 'клиент Артур, бюджет 70', classify: async () => leadResponse({ entities: { clientName: 'Артур' } }), handlers: h })
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.equal(h.calls.sendClarification.length, 1)
})

// TELEGRAM-AI-INTENT-FALLBACK-VAGUE-TEXT-FIX-1 — the reported bug, end-to-end.
test('FIX: vague "клиент вроде что-то хотел" → NO draft (no save button), clarification only, NO CRM write', async () => {
  const h = makeHandlers()
  const handled = await runAiIntentFallback({
    text: 'ну там короче клиент вроде что-то хотел',
    classify: async () => leadResponse({ confidence: 0.8, entities: {} }), // create_lead, empty fields
    handlers: h,
  })
  assert.equal(handled, true)
  assert.equal(h.calls.createLeadDraft.length, 0, 'no draft → no "✅ Сохранить" card')
  assert.deepEqual(h.calls.sendClarification, [COPY.leadMissingFields])
  assert.equal(h.calls.crmWrite.length, 0, 'no CRM write')
})

test('FIX: messy lead WITH name+phone still produces the confirm-gated draft (unchanged)', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({
    text: 'Артем хочет двушку до 70к, номер 89991234567',
    classify: async () => leadResponse({ entities: { clientName: 'Артем', phone: '+79991234567', budget: 70000 } }),
    handlers: h,
  })
  assert.equal(h.calls.createLeadDraft.length, 1)
  assert.equal(h.calls.sendClarification.length, 0)
  assert.equal(h.calls.crmWrite.length, 0, 'still no write before confirm')
})

test('FIX: AI create_task intent → clarification, never an AI draft (deterministic task flow is separate/unchanged)', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({ text: 'что-то про задачу', classify: async () => leadResponse({ intent: 'create_task', entities: {} }), handlers: h })
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.equal(h.calls.sendClarification.length, 1)
  assert.equal(h.calls.crmWrite.length, 0)
})

test('runAiIntentFallback: classifier throwing degrades to safe clarification', async () => {
  const h = makeHandlers()
  const handled = await runAiIntentFallback({ text: 'x', classify: async () => { throw new Error('gateway down') }, handlers: h })
  assert.equal(handled, true)
  assert.equal(h.calls.createLeadDraft.length, 0)
  assert.deepEqual(h.calls.sendClarification, [COPY.lowConfidence])
  assert.equal(h.calls.audit.at(-1).errorCode, 'ai_unavailable')
})

test('runAiIntentFallback: records an attempt audit event then an outcome event', async () => {
  const h = makeHandlers()
  await runAiIntentFallback({ text: 'x', classify: async () => leadResponse(), handlers: h })
  assert.equal(h.calls.audit[0].stage, 'attempt')
  assert.equal(h.calls.audit[0].routeResult, 'ai_fallback_used')
  assert.equal(h.calls.audit.at(-1).stage, 'outcome')
  assert.equal(h.calls.audit.at(-1).routeResult, 'draft_created')
})

test('runAiIntentFallback: NEVER calls a CRM create endpoint across all branches', async () => {
  const branches = [
    leadResponse(),
    leadResponse({ confidence: 0.2 }),
    leadResponse({ entities: { clientName: 'Артур' } }),
    leadResponse({ intent: 'create_task', entities: {} }),
    leadResponse({ intent: 'schedule_showing', entities: {} }),
    leadResponse({ intent: 'unknown', entities: {} }),
    'totally malformed',
    { junk: true },
  ]
  for (const resp of branches) {
    const h = makeHandlers()
    await runAiIntentFallback({ text: 'x', classify: async () => resp, handlers: h })
    assert.equal(h.calls.crmWrite.length, 0, 'no CRM write in any branch')
  }
})

// ── integration with the real single-owner pipeline ──────────────────────────────

test('pipeline: a deterministic handler that owns the message NEVER triggers AI', async () => {
  let classifyCalls = 0
  const classify = async () => { classifyCalls += 1; return leadResponse() }
  const h = makeHandlers()

  const routed = await runTextPipeline({
    deterministic: [
      { name: 'task', run: async () => false },
      { name: 'lead', run: async () => true }, // deterministic owner
      { name: 'note', run: async () => false },
    ],
    aiFallback: () => runAiIntentFallback({ text: 'x', classify, handlers: h }),
  })

  assert.equal(routed.owner, 'lead')
  assert.equal(classifyCalls, 0, 'AI classifier must not be called when a deterministic handler owns the message')
  assert.equal(h.calls.createLeadDraft.length, 0)
})

test('pipeline: AI fallback runs ONLY when every deterministic handler declines', async () => {
  let classifyCalls = 0
  const classify = async () => { classifyCalls += 1; return leadResponse() }
  const h = makeHandlers()

  const routed = await runTextPipeline({
    deterministic: [
      { name: 'task', run: async () => false },
      { name: 'lead', run: async () => false },
    ],
    aiFallback: () => runAiIntentFallback({ text: 'Артур +7 999 111 22 33', classify, handlers: h }),
  })

  assert.equal(routed.ai, true)
  assert.equal(routed.owner, 'ai_fallback')
  assert.equal(classifyCalls, 1)
  assert.equal(h.calls.createLeadDraft.length, 1)
})

// ── source-level safety scan: the module imports no network/CRM/provider client ──

test('module source makes no direct network/CRM/provider call', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'aiIntentFallback.js'), 'utf8')
  assert.ok(!/require\(['"][^'"]*outboxClient['"]\)/.test(src), 'must not require the CRM/outbox client')
  assert.ok(!/\bfetch\s*\(/.test(src), 'must not call fetch directly')
  assert.ok(!/createHmac|x-gateway-signature|anthropic|api\.telegram\.org/i.test(src), 'must not embed provider/gateway calls')
  assert.ok(!/process\.env/.test(src), 'pure module must not read env')
})
