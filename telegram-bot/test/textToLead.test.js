'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — deterministic lead parser unit tests
// (no provider/LLM/network/ledger).

const {
  parseLeadText,
  extractPhone,
  extractBudget,
  extractPropertyFormat,
  guessLeadName,
  classifyIntent,
} = require('../src/textToLead')

test('parses a simple rent lead (intent + format + budget)', () => {
  const r = parseLeadText('Клиент хочет снять студию до 45к, без животных, срочно')
  assert.equal(r.ok, true)
  assert.equal(r.intentType, 'parse_lead')
  assert.equal(r.intent, 'rent')
  assert.equal(r.intentLabel, 'Аренда')
  assert.equal(r.propertyType, 'студия')
  assert.equal(r.budget, 45000)
})

test('parses a buy lead with budget (8 млн) + name + area', () => {
  const r = parseLeadText('Лид с Авито: Иван, интересуется квартирой на Чистопольской, бюджет 8 млн, ипотека')
  assert.equal(r.ok, true)
  assert.equal(r.intent, 'buy')
  assert.equal(r.budget, 8_000_000)
  assert.equal(r.fullName, 'Иван') // not "Авито", not "Лид"
  assert.ok(r.area && /Чистопольской/.test(r.area))
})

test('parses a full lead with phone, rooms, budget, name, area', () => {
  const r = parseLeadText('Анна, ищет 2к квартиру до 70 тысяч, район центр/квартал, телефон +79001234567')
  assert.equal(r.ok, true)
  assert.equal(r.fullName, 'Анна')
  assert.equal(r.phone, '+79001234567')
  assert.equal(r.rooms, 2)
  assert.equal(r.propertyType, '2-комн')
  assert.equal(r.budget, 70000)
  assert.ok(r.area && /центр/.test(r.area))
  assert.deepEqual(r.missingFields, []) // name + phone present
  assert.equal(r.confidence, 'high')
})

test('extracts + normalizes a Russian phone', () => {
  assert.equal(extractPhone('звоните +7 900 123-45-67'), '+79001234567')
  assert.equal(extractPhone('тел 89001234567'), '+79001234567')
  assert.equal(extractPhone('телефон +7...'), null) // placeholder, not a phone
  assert.equal(extractPhone('бюджет 8 млн'), null) // a budget is not a phone
})

test('normalizes budget from "70к", "70 тысяч", "8 млн", "5 млн"', () => {
  assert.equal(extractBudget('до 70к'), 70000)
  assert.equal(extractBudget('до 70 тысяч'), 70000)
  assert.equal(extractBudget('бюджет 8 млн'), 8_000_000)
  assert.equal(extractBudget('бюджет 5 млн'), 5_000_000)
  assert.equal(extractBudget('1.5 млн'), 1_500_000)
})

test('"2к" is rooms, not a 2000 budget', () => {
  assert.equal(extractBudget('ищет 2к квартиру'), null)
  assert.equal(extractPropertyFormat('ищет 2к квартиру').rooms, 2)
  assert.equal(extractPropertyFormat('двушку в центре').rooms, 2)
  assert.equal(extractPropertyFormat('студию').propertyType, 'студия')
})

test('intent classification: rent / buy / sell / unknown', () => {
  assert.equal(classifyIntent('хочет снять квартиру'), 'rent')
  assert.equal(classifyIntent('хочет купить, ипотека'), 'buy')
  assert.equal(classifyIntent('хочет продать дом'), 'sell')
  assert.equal(classifyIntent('просто вопрос про район'), 'unknown')
})

test('does NOT hijack a pure task message', () => {
  assert.equal(parseLeadText('завтра в 12 позвонить Анне'), null)
  assert.equal(parseLeadText('напомни сегодня в 18 отправить подборку'), null)
})

test('does NOT hijack non-lead chatter', () => {
  assert.equal(parseLeadText('Привет, как дела?'), null)
  assert.equal(parseLeadText('Спасибо!'), null)
  assert.equal(parseLeadText(''), null)
  assert.equal(parseLeadText('/lead'), null) // commands are never leads
})

test('lead without a name/phone still parses but flags missingFields', () => {
  const r = parseLeadText('Клиент хочет снять студию до 45к')
  assert.equal(r.ok, true)
  assert.ok(r.missingFields.includes('fullName'))
  assert.ok(r.missingFields.includes('phone'))
})

test('guessLeadName excludes sources, addresses, and leading verbs', () => {
  assert.equal(guessLeadName('Анна, ищет квартиру'), 'Анна')
  assert.equal(guessLeadName('Лид с Авито: Иван интересуется'), 'Иван')
  assert.equal(guessLeadName('Хочу снять студию'), null) // leading verb, not a name
  assert.equal(guessLeadName('квартира на Ленина'), null) // address, not a name
})

test('rawText + notes are preserved (audit) and capped', () => {
  const long = 'клиент ' + 'a'.repeat(800)
  const r = parseLeadText(long)
  assert.ok(r.rawText.length <= 500)
  assert.ok(r.notes.length <= 500)
})

test('parser is pure: same input → same output, no time dependency', () => {
  const a = parseLeadText('Анна, ищет 2к до 70к, +79001234567')
  const b = parseLeadText('Анна, ищет 2к до 70к, +79001234567')
  assert.deepEqual(a, b)
})
