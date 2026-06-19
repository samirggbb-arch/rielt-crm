'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// AI-DRAFT-ENRICHMENT-1 — pure enrichment formatter + honest response mapping. The real AI call +
// ledger happen in the backend (/bot/enrich-lead); this module never calls a provider or writes.

const {
  ENRICH_COPY,
  buildEnrichRequest,
  renderEnrichmentCard,
  messageFromEnrichResponse,
  messageFromEnrichOutcome,
} = require('../src/aiDraftEnrichment')

const ENRICHMENT = {
  quality: 'warm',
  risk: 'medium',
  missingFields: ['способ оплаты', 'срок сделки', 'точный район'],
  questions: ['Ипотека или наличные?', 'Когда планируете сделку?', 'Какие районы точно подходят?'],
  clientMessage: 'Алина, поняла вас. Подскажите, пожалуйста: ипотека или наличные и когда планируете сделку?',
  nextTask: 'Уточнить способ оплаты, срок покупки и точный район.',
  recommendation: 'Подтвердить бюджет и предложить 2-3 варианта в центре.',
}

// ── buildEnrichRequest — compact lead fields only, no secrets ────────────────────────────
test('buildEnrichRequest maps a lead draft payload to compact fields', () => {
  const req = buildEnrichRequest({
    fullName: 'Алина', phone: '+79991234567', intentLabel: 'Покупка', budgetLabel: '8 млн ₽',
    propertyType: '2-комн', area: 'центр', rawText: 'хочет 2к в центре до 8 млн', missingFields: ['срок'],
  })
  assert.equal(req.name, 'Алина')
  assert.equal(req.phone, '+79991234567')
  assert.equal(req.intent, 'Покупка')
  assert.equal(req.budget, '8 млн ₽')
  assert.equal(req.location, 'центр')
  assert.equal(req.format, '2-комн')
  assert.ok(/2к в центре/.test(req.notes))
  assert.deepEqual(req.missingFields, ['срок'])
})

// ── renderEnrichmentCard — required sections + 🧠 label ──────────────────────────────────
test('renderEnrichmentCard renders the 🧠 ИИ-рекомендации card with all sections', () => {
  const card = renderEnrichmentCard(ENRICHMENT)
  assert.ok(card.includes('🧠') && card.includes('ИИ-рекомендации'))
  assert.ok(/Качество лида: тёплый/.test(card))
  assert.ok(/Риск потери: средний/.test(card))
  assert.ok(card.includes('Не хватает:') && card.includes('способ оплаты'))
  assert.ok(card.includes('Что уточнить:') && card.includes('Ипотека или наличные?'))
  assert.ok(card.includes('Сообщение клиенту:') && card.includes('Алина, поняла вас'))
  assert.ok(card.includes('Следующая задача:'))
  assert.ok(card.includes('Рекомендация:'))
})

// ── messageFromEnrichResponse — honest mapping (success / credits / failure) ─────────────
test('success response → the 🧠 card', () => {
  const msg = messageFromEnrichResponse({ ok: true, enrichment: ENRICHMENT, usage: { ledgered: true } })
  assert.ok(msg.includes('🧠') && msg.includes('ИИ-рекомендации') && /тёплый/.test(msg))
})

test('insufficient credits → credits message, NO 🧠', () => {
  const msg = messageFromEnrichResponse({ ok: false, aiSkipped: true, reason: 'insufficient_credits', enrichment: null })
  assert.equal(msg, ENRICH_COPY.insufficientCredits)
  assert.ok(!msg.includes('ИИ-рекомендации'))
})

test('provider/backend failure → honest unavailable, NO fake 🧠 card', () => {
  for (const resp of [{ ok: false, aiUsed: false, enrichment: null }, null, {}, { ok: true, enrichment: null }]) {
    const msg = messageFromEnrichResponse(resp)
    assert.equal(msg, ENRICH_COPY.unavailable)
    // honest "temporarily unavailable" copy may mention the feature name, but must NOT be the card
    assert.ok(!msg.includes('🧠') && !msg.includes('Качество лида'), 'no fake recommendations card')
  }
})

// ── AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — distinguishable failure outcomes ─────
test('messageFromEnrichOutcome: 404/401/403/5xx/network map to distinct copy; draft always kept', () => {
  const mk = (s) => { const e = new Error('x'); if (s != null) e.status = s; return e }
  assert.equal(messageFromEnrichOutcome(null, mk(404)), ENRICH_COPY.notDeployed)
  assert.equal(messageFromEnrichOutcome(null, mk(401)), ENRICH_COPY.accessError)
  assert.equal(messageFromEnrichOutcome(null, mk(403)), ENRICH_COPY.accessError)
  assert.equal(messageFromEnrichOutcome(null, mk(500)), ENRICH_COPY.serverError)
  assert.equal(messageFromEnrichOutcome(null, mk(null)), ENRICH_COPY.serverError) // network (no status)
  assert.equal(messageFromEnrichOutcome(null, mk(429)), ENRICH_COPY.unavailable) // other 4xx → temporary
  for (const c of [ENRICH_COPY.notDeployed, ENRICH_COPY.accessError, ENRICH_COPY.serverError, ENRICH_COPY.unavailable]) {
    assert.ok(/Черновик сохранён/.test(c), 'every failure keeps the draft')
    assert.ok(!c.includes('🧠') && !c.includes('Качество лида'), 'no fake card on failure')
  }
})

test('messageFromEnrichOutcome (2xx body): aiSkipped→coins, ok+enrichment→🧠 card, ok:false→temporary', () => {
  assert.equal(messageFromEnrichOutcome({ aiSkipped: true }, null), ENRICH_COPY.insufficientCredits)
  assert.ok(/🪙/.test(ENRICH_COPY.insufficientCredits) && /AI-коин/i.test(ENRICH_COPY.insufficientCredits))
  assert.ok(messageFromEnrichOutcome({ ok: true, enrichment: ENRICHMENT }, null).includes('🧠'))
  assert.equal(messageFromEnrichOutcome({ ok: false, aiUsed: false, enrichment: null }, null), ENRICH_COPY.unavailable)
})

// buildEnrichRequest robust to the LOW-CONFIDENCE PARTIAL payload shape (district/budgetRaw/dealType/rooms)
test('buildEnrichRequest maps the partial low-conf payload shape too', () => {
  const req = buildEnrichRequest({ name: 'Алина', phone: '+79991551234', dealType: 'rent', budgetRaw: '64 000 ₽/мес', district: 'центр', rooms: 3, comment: 'кривое сообщение' })
  assert.equal(req.name, 'Алина')
  assert.equal(req.intent, 'Аренда') // dealType → intent label
  assert.equal(req.budget, '64 000 ₽/мес') // budgetRaw
  assert.equal(req.location, 'центр') // district
  assert.equal(req.format, '3-комн') // rooms → format
  assert.ok(/кривое/.test(req.notes))
})

// ── module purity (no network/provider/env) ──────────────────────────────────────────────
test('module is pure: no network/crm/provider/env', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'aiDraftEnrichment.js'), 'utf8')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src), 'no network/crm call')
  assert.ok(!/process\.env/.test(src), 'no env read')
  assert.ok(!/anthropic|claude|api\.telegram\.org/i.test(src), 'no provider/transport')
})
