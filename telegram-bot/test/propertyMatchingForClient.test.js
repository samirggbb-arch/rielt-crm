'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// PROPERTY-MATCHING-FOR-CLIENT-1 — additive "подбери объекты клиенту" module. Pure intent + ranking
// engine + honest live flow (no bot property endpoint → objects-unavailable, never a fake match).

const {
  parseMatchIntent,
  guessMatchClientQuery,
  rankPropertiesForClient,
  renderMatchCard,
  MATCH_COPY,
} = require('../src/propertyMatching')
const { parsePropertyText } = require('../src/textToProperty')
const { parseTextToTask } = require('../src/textToTask')
const { parseNoteText } = require('../src/textToNote')

const BOT_SRC = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')

// ── AC1 — intent detection on all the user examples ─────────────────────────────────────
test('AC1: the user examples route to property_match with a client query', () => {
  const cases = [
    ['Подбери Алине квартиру на основе её предпочтений', 'Алине'],
    ['Найди объекты для Алины', 'Алины'],
    ['Что можно предложить Алине?', 'Алине'],
    ['Подбери варианты клиенту Алина', 'Алина'],
    ['Подбери Руслану объект', 'Руслану'],
    ['Какие квартиры показать Алине?', 'Алине'],
  ]
  for (const [text, name] of cases) {
    const m = parseMatchIntent(text)
    assert.ok(m && m.intentType === 'property_match', `match: ${text}`)
    assert.equal(m.clientQuery, name)
    assert.ok(m.clientStem && m.clientStem.length >= 3)
  }
})

test('AC1: a match request is NOT a property-create / task / note intent', () => {
  const t = 'Подбери Алине квартиру на основе её предпочтений'
  assert.equal(parsePropertyText(t), null, 'not property-create')
  assert.equal(parseTextToTask(t), null, 'not a task')
  assert.equal(parseNoteText(t), null, 'not a note')
})

test('property-match parser ignores create/lead/task/note messages (no cross-trigger)', () => {
  for (const t of ['Добавь объект: 2к, 64 м2, 8.4 млн', 'Создай клиента Алина, телефон +79991234567', 'напомни завтра позвонить Анне', 'заметка по Анне: любит центр']) {
    assert.equal(parseMatchIntent(t), null, `must not match: ${t}`)
  }
})

test('guessMatchClientQuery skips command words, returns the name', () => {
  assert.equal(guessMatchClientQuery('Подбери Руслану объект'), 'Руслану')
  assert.equal(guessMatchClientQuery('Найди объекты'), null) // no name
})

// ── AC5 — ranking + render with mock client + properties ────────────────────────────────
const MOCK_CLIENT = { fullName: 'Алина', dealType: 'sale', budget: 8000000, avoidFormats: ['студия'], district: 'Центр', prefs: ['метро', 'школы'] }
const MOCK_PROPS = [
  { id: '1', propertyType: '2-комн', rooms: 2, location: 'Центр', price: 7900000, priceLabel: '7.9 млн ₽', area: 64, dealType: 'sale', features: ['метро'] },
  { id: '2', propertyType: 'студия', rooms: 0, location: 'Центр', price: 6000000, priceLabel: '6 млн ₽', dealType: 'sale', features: ['метро'] },
  { id: '3', propertyType: 'евро-2', rooms: 2, location: 'Вахитовский', price: 8100000, priceLabel: '8.1 млн ₽', dealType: 'sale', features: ['метро'] },
  { id: '4', propertyType: '3-комн', rooms: 3, location: 'Дальний', price: 20000000, priceLabel: '20 млн ₽', dealType: 'sale', features: [] },
  { id: '5', propertyType: '1-комн', rooms: 1, location: 'Центр', price: 5000000, priceLabel: '5 млн ₽', dealType: 'rent', features: [] },
]

test('AC5: ranks top matches, excludes rejected format / over-budget / wrong deal type', () => {
  const ranked = rankPropertiesForClient(MOCK_CLIENT, MOCK_PROPS, { limit: 3 })
  const ids = ranked.map((r) => r.property.id)
  assert.ok(!ids.includes('2'), 'studio excluded (avoidFormats)')
  assert.ok(!ids.includes('4'), '20 млн excluded (far over budget)')
  assert.ok(!ids.includes('5'), 'rent excluded (client wants sale)')
  assert.equal(ids[0], '1', 'best match (in budget + center + metro) ranks first')
  assert.ok(ranked[0].reasons.length >= 1)
})

test('AC5: render shows ⚡ label, reasons, risks, recommendation', () => {
  const ranked = rankPropertiesForClient(MOCK_CLIENT, MOCK_PROPS, { limit: 3 })
  const card = renderMatchCard('Алины', ranked)
  assert.ok(card.includes('⚡') && card.includes('Быстрый подбор объектов для Алины'))
  assert.ok(!card.includes('🧠'), 'deterministic → no fake AI label')
  assert.ok(card.includes('Почему подходит'))
  assert.ok(card.includes('Риск:'), 'risk shown for the slightly-over-budget option')
  assert.ok(card.includes('Рекомендация'))
})

test('🧠 label only when a real AI pass is used (opts.aiUsed)', () => {
  const ranked = rankPropertiesForClient(MOCK_CLIENT, MOCK_PROPS)
  const aiCard = renderMatchCard('Алины', ranked, { aiUsed: true })
  assert.ok(aiCard.includes('🧠') && aiCard.includes('Подбор объектов для Алины'))
  assert.ok(!aiCard.includes('⚡'))
})

test('weak preferences → preliminary note + what to clarify', () => {
  const card = renderMatchCard('Алины', rankPropertiesForClient({ fullName: 'Алина', dealType: 'sale' }, MOCK_PROPS), { weakPreferences: true })
  assert.ok(card.includes('мало предпочтений'))
  assert.ok(/бюджет, район, формат/.test(card))
})

// ── AC2/AC3/AC4 — honest copy for not-found / multiple / properties-unavailable ─────────
test('AC2/AC3/AC4: honest copy (not-found / choose / objects-unavailable), no invented data', () => {
  assert.match(MATCH_COPY.notFound('Алина'), /Не нашёл клиента «Алина»/)
  assert.match(MATCH_COPY.chooseClient('Алина', ['Алина П.', 'Алина С.']), /несколько клиентов[\s\S]*Алина П\.[\s\S]*Уточните/)
  assert.match(MATCH_COPY.propertiesUnavailable('Алина'), /Пока не вижу доступных объектов[\s\S]*Добавьте объекты/)
})

// ── bot.js wiring + safety (no CRM write, no fake match) ────────────────────────────────
test('bot.js wires property_match BEFORE lead and uses honest copy', () => {
  assert.ok(/async function maybeHandleTextToPropertyMatch\(message, chatId, text\)/.test(BOT_SRC))
  assert.ok(/name: 'property_match', run: \(\) => maybeHandleTextToPropertyMatch\([\s\S]*?name: 'lead'/.test(BOT_SRC), 'property_match registered before lead')
  for (const c of ['MATCH_COPY.needClient', 'MATCH_COPY.notFound', 'MATCH_COPY.chooseClient', 'MATCH_COPY.propertiesUnavailable']) {
    assert.ok(BOT_SRC.includes(c), `live flow uses ${c}`)
  }
})

test('AC6: match handler does READ-only fetches (no writes) and ranks ONLY real fetched data', () => {
  const idx = BOT_SRC.indexOf('async function maybeHandleTextToPropertyMatch')
  const end = BOT_SRC.indexOf('async function maybeHandleAssistant', idx)
  const slice = BOT_SRC.slice(idx, end)
  // reads: client search + the new context + property-search endpoints
  assert.ok(/\/telegram\/bot\/clients\/search/.test(slice), 'resolves client via the safe search read')
  assert.ok(/\/telegram\/bot\/clients\/.*\/context/.test(slice), 'loads compact client context (read)')
  assert.ok(/\/telegram\/bot\/properties\/search/.test(slice), 'loads compact properties (read)')
  // never writes
  assert.ok(!/method:\s*'POST'/.test(slice), 'no POST / no write')
  // ranks ONLY after properties are fetched; if none → honest fallback (no fabrication)
  assert.ok(/if \(!properties\.length\)[\s\S]*?MATCH_COPY\.propertiesUnavailable/.test(slice), 'empty properties → honest fallback')
  assert.ok(/rankPropertiesForClient\(matchClient, properties/.test(slice), 'ranks the REAL fetched properties')
  // pure modules: no network/crm/env
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'propertyMatching.js'), 'utf8')
  assert.ok(!/\bfetch\s*\(/.test(src) && !/\bcrm\s*\(/.test(src) && !/process\.env/.test(src))
})

test('BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1: handler feeds endpoint data into the engine + render', () => {
  const idx = BOT_SRC.indexOf('async function maybeHandleTextToPropertyMatch')
  const end = BOT_SRC.indexOf('async function maybeHandleAssistant', idx)
  const slice = BOT_SRC.slice(idx, end)
  assert.ok(/renderMatchCard\(matchClient\.fullName, ranked, \{ aiUsed: false, weakPreferences/.test(slice), 'renders ⚡ matches (deterministic, weak-pref aware)')
  // graceful fallback: context/property fetch failures are caught, never crash
  assert.ok(/catch \(err\)[\s\S]*?property-match client context failed/.test(slice) && /catch \(err\)[\s\S]*?property-match property search failed/.test(slice), 'context + property fetch errors degrade gracefully')
})
