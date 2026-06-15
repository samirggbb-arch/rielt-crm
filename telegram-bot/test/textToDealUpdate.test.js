'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-DEAL-UPDATE-FLOW-1 — deterministic deal-update parser. Pure, no network.
const { parseDealUpdateText } = require('../src/textToDealUpdate')

test('budget raise → deal_update with structured budget', () => {
  const r = parseDealUpdateText('Тимур поднял бюджет до 90к')
  assert.equal(r && r.intent, 'deal_update')
  assert.equal(r.clientQuery, 'Тимур')
  assert.equal(r.operations.budget, 90000)
  assert.equal(r.operations.refuse, undefined)
})

test('budget raise + narrowed preference → budget + note', () => {
  const r = parseDealUpdateText('Тимур поднял бюджет до 90к и хочет только Чистопольскую')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.operations.budget, 90000)
  assert.ok(r.operations.noteAppend && /только Чистопольскую/.test(r.operations.noteAppend))
})

test('narrowed preference only → note (no budget)', () => {
  const r = parseDealUpdateText('Тимур хочет только Чистопольскую')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.operations.budget, undefined)
  assert.ok(r.operations.noteAppend && /только Чистопольскую/.test(r.operations.noteAppend))
})

test('district change → note', () => {
  const r = parseDealUpdateText('Тимур сменил район на Чистопольскую')
  assert.equal(r.intent, 'deal_update')
  assert.ok(r.operations.noteAppend && /район/.test(r.operations.noteAppend))
})

test('budget lowered → structured budget', () => {
  const r = parseDealUpdateText('по Тимуру снизил бюджет до 70к')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.clientQuery, 'Тимуру') // raw inflected form
  assert.equal(r.clientStem, 'Тимур')
  assert.equal(r.operations.budget, 70000)
})

test('refusal → refuse op (exclusive, dominant)', () => {
  const r = parseDealUpdateText('По Тимуру отказ, аренду больше не ищет')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.operations.refuse, true)
  assert.equal(r.operations.budget, undefined)
  assert.ok(r.operations.reason)
})

test('refusal "отказался" → refuse op', () => {
  const r = parseDealUpdateText('Тимур отказался')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.operations.refuse, true)
})

// ---- must NOT hijack other flows ----

test('plain task "позвони Тимуру завтра" → null (not a deal update)', () => {
  assert.equal(parseDealUpdateText('позвони Тимуру завтра'), null)
})

test('lead/client intent "Тимур хочет аренду до 85к" → null (no change verb, no «только»)', () => {
  assert.equal(parseDealUpdateText('Тимур хочет аренду до 85к'), null)
})

test('vague "ну он вроде поменял условия" → null (no concrete deal signal)', () => {
  assert.equal(parseDealUpdateText('ну он вроде поменял условия'), null)
})

test('client-update phrasings stay out: "Иван передумал, хочет аренду до 60к" → null', () => {
  // owned by update_client (передумал marker); deal-update must not claim it.
  assert.equal(parseDealUpdateText('Иван передумал, хочет аренду до 60к'), null)
})

test('client-update phrasing "Анна больше не хочет первый этаж" → null', () => {
  assert.equal(parseDealUpdateText('Анна больше не хочет первый этаж'), null)
})

test('no client name "Клиент поднял бюджет до 90к" → budget op but client missing', () => {
  const r = parseDealUpdateText('Клиент поднял бюджет до 90к')
  assert.equal(r.intent, 'deal_update')
  assert.equal(r.clientQuery, null)
  assert.ok(r.missingFields.includes('client'))
})

test('empty / slash / non-string → null (safe)', () => {
  assert.equal(parseDealUpdateText(''), null)
  assert.equal(parseDealUpdateText('/start'), null)
  assert.equal(parseDealUpdateText(null), null)
  assert.equal(parseDealUpdateText(undefined), null)
})
