'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — the bot transport adapter + bot.js wiring scan.

const { createIntentClassifier } = require('../src/aiIntentClient')

function validClassification(overrides = {}) {
  return {
    intent: 'create_lead',
    confidence: 0.9,
    language: 'ru',
    entities: { clientName: 'Артур', phone: '+79991112233' },
    missingFields: [],
    summary: 'lead',
    safety: { shouldCreateDraft: true, requiresConfirmation: true },
    ...overrides,
  }
}

test('createIntentClassifier throws without a crm() function', () => {
  assert.throws(() => createIntentClassifier({}), /requires a crm/)
})

test('classify POSTs to /telegram/bot/classify-intent via crm() with {chatId,text}', async () => {
  const seen = []
  const crm = async (pathArg, opts) => {
    seen.push({ pathArg, opts })
    return { aiSkipped: false, aiUsed: true, classification: validClassification() }
  }
  const classify = createIntentClassifier({ crm })
  const r = await classify('123', 'Артур хочет снять 2к')

  assert.equal(seen.length, 1)
  assert.equal(seen[0].pathArg, '/telegram/bot/classify-intent')
  assert.equal(seen[0].opts.method, 'POST')
  assert.deepEqual(JSON.parse(seen[0].opts.body), { chatId: '123', text: 'Артур хочет снять 2к' })
  assert.equal(r.aiSkipped, false)
  assert.equal(r.classification.intent, 'create_lead')
})

test('classify passes through aiSkipped (insufficient credits)', async () => {
  const crm = async () => ({ aiSkipped: true, reason: 'insufficient_credits', classification: null })
  const r = await createIntentClassifier({ crm })('1', 'x')
  assert.equal(r.aiSkipped, true)
  assert.equal(r.reason, 'insufficient_credits')
})

test('classify degrades to {aiSkipped:false, classification:null} when crm throws', async () => {
  const crm = async () => { throw new Error('network down') }
  const r = await createIntentClassifier({ crm })('1', 'x')
  assert.deepEqual(r, { aiSkipped: false, classification: null })
})

test('classify returns null classification on a non-object/empty backend response', async () => {
  for (const resp of [null, undefined, 'oops', 42]) {
    const r = await createIntentClassifier({ crm: async () => resp })('1', 'x')
    assert.deepEqual(r, { aiSkipped: false, classification: null })
  }
})

// ── bot.js wiring source-scan (no Telegram/CRM network needed) ────────────────────

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

test('bot.js wires the classifier through the existing crm() helper', () => {
  assert.ok(/require\(['"]\.\/aiIntentClient['"]\)/.test(BOT_SRC), 'requires aiIntentClient')
  assert.ok(/createIntentClassifier\(\s*\{\s*crm\s*\}\s*\)/.test(BOT_SRC), 'builds the classifier with crm()')
})

test('bot.js AI fallback wiring line is UNCHANGED (handleIntakeLead stays the single-owner fallback)', () => {
  assert.ok(
    /aiFallback:\s*async \(\) => await handleIntakeLead\(message\)/.test(BOT_SRC),
    'the pinned pipeline wiring line must remain byte-identical',
  )
})

test('handleIntakeLead drives runAiIntentFallback and the backend classifier (no direct /parse-lead in it)', () => {
  const body = BOT_SRC.slice(BOT_SRC.indexOf('async function handleIntakeLead'))
  const fnBody = body.slice(0, body.indexOf('\nasync function ', 1))
  assert.ok(/classifyIntent\(chatId, rawText\)/.test(fnBody), 'calls the injected classifier')
  assert.ok(/runAiIntentFallback\(/.test(fnBody), 'feeds runAiIntentFallback')
  assert.ok(/aiLeadStates\.set\(/.test(fnBody), 'lead draft reuses the existing aiLeadStates confirm card')
  assert.ok(/aiConfirmKeyboard\(/.test(fnBody), 'draft uses the existing confirm/cancel keyboard')
  // SAFETY: the fallback handlers must not write to the CRM directly (only draft/clarify).
  assert.ok(!/\/telegram\/bot\/leads['"]/.test(fnBody), 'must not POST /telegram/bot/leads from the AI fallback')
  assert.ok(!/\/telegram\/bot\/parsed-leads['"]/.test(fnBody), 'must not POST /telegram/bot/parsed-leads — that happens only on explicit confirm')
})
