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
    assert.ok(!msg.includes('ИИ-рекомендации'), 'no fake recommendations card')
  }
})

// ── module purity (no network/provider/env) ──────────────────────────────────────────────
test('module is pure: no network/crm/provider/env', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'aiDraftEnrichment.js'), 'utf8')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src), 'no network/crm call')
  assert.ok(!/process\.env/.test(src), 'no env read')
  assert.ok(!/anthropic|claude|api\.telegram\.org/i.test(src), 'no provider/transport')
})
