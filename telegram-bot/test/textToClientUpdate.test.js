'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — deterministic client-update parser unit tests
// (no provider/LLM/network/ledger).

const {
  parseClientUpdateText,
  extractPhone,
  extractBudget,
  extractStatus,
  guessClientQuery,
  stemName,
} = require('../src/textToClientUpdate')

test('parses "у Анны бюджет теперь 8 млн" → budget update', () => {
  const r = parseClientUpdateText('у Анны бюджет теперь 8 млн')
  assert.equal(r.intent, 'update_client')
  assert.equal(r.clientQuery, 'Анны')
  assert.equal(r.clientStem, 'Анн') // case-stemmed for substring search
  assert.equal(r.updates.budget, 8_000_000)
  assert.ok(!r.updates.noteText) // purely structured
  assert.deepEqual(r.missingFields, [])
})

test('parses "обнови Анну: бюджет 9 млн, район центр" → budget + note', () => {
  const r = parseClientUpdateText('обнови Анну: бюджет 9 млн, район центр')
  assert.equal(r.clientQuery, 'Анну')
  assert.equal(r.updates.budget, 9_000_000)
  assert.ok(r.updates.noteText && /район центр/.test(r.updates.noteText)) // leftover → note
})

test('parses "у Марии новый телефон +7 999 111 22 33" → phone update', () => {
  const r = parseClientUpdateText('у Марии новый телефон +7 999 111 22 33')
  assert.equal(r.clientQuery, 'Марии')
  assert.equal(r.updates.phone, '+79991112233')
  assert.ok(!r.updates.noteText)
})

test('parses "Иван передумал, хочет аренду до 60к" → budget + note + intent rent', () => {
  const r = parseClientUpdateText('Иван передумал, хочет аренду до 60к')
  assert.equal(r.clientQuery, 'Иван')
  assert.equal(r.updates.budget, 60000)
  assert.equal(r.updates.intent, 'rent')
  assert.ok(r.updates.noteText && /передумал/.test(r.updates.noteText))
})

test('parses "по Анне измени статус на горячий" → status Hot', () => {
  const r = parseClientUpdateText('по Анне измени статус на горячий')
  assert.equal(r.clientQuery, 'Анне')
  assert.equal(r.updates.status, 'Hot')
  assert.ok(!r.updates.noteText)
})

test('"клиент Сергей горячий, готов смотреть завтра" → status Hot + note', () => {
  const r = parseClientUpdateText('клиент Сергей горячий, готов смотреть завтра')
  assert.equal(r.clientQuery, 'Сергей')
  assert.equal(r.updates.status, 'Hot')
  assert.ok(r.updates.noteText && /готов смотреть/.test(r.updates.noteText))
})

test('"Анна больше не хочет первый этаж" → note-only update', () => {
  const r = parseClientUpdateText('Анна больше не хочет первый этаж')
  assert.equal(r.clientQuery, 'Анна')
  assert.ok(r.updates.noteText && /первый этаж/.test(r.updates.noteText))
  assert.ok(!r.updates.phone && r.updates.budget == null && !r.updates.status)
})

test('extractPhone / extractBudget / extractStatus helpers', () => {
  assert.equal(extractPhone('новый телефон +7 999 111 22 33'), '+79991112233')
  assert.equal(extractBudget('бюджет теперь 8 миллионов'), 8_000_000)
  assert.equal(extractBudget('до 60к'), 60000)
  assert.equal(extractStatus('теперь горячая'), 'Hot')
  assert.equal(extractStatus('клиент холодный'), 'Cold')
})

test('stemName strips Russian case endings for substring search', () => {
  assert.equal(stemName('Анны'), 'Анн')
  assert.equal(stemName('Марии'), 'Мари')
  assert.equal(stemName('Анну'), 'Анн')
  assert.equal(stemName('Иван'), 'Иван') // consonant end → unchanged
})

test('does NOT hijack a pure task message', () => {
  assert.equal(parseClientUpdateText('завтра в 12 позвонить Анне'), null)
})

test('does NOT hijack an inbound lead (no update marker)', () => {
  assert.equal(parseClientUpdateText('Анна, ищет 2к квартиру до 70 тысяч, +79001234567'), null)
})

test('does NOT hijack an add-note message', () => {
  assert.equal(parseClientUpdateText('заметка по Анне: что-то важное'), null) // no update marker
})

test('does NOT hijack a showing message', () => {
  assert.equal(parseClientUpdateText('завтра в 15 показ Анне на Чистопольской'), null)
})

test('non-update chatter returns null', () => {
  assert.equal(parseClientUpdateText('Привет, как дела?'), null)
  assert.equal(parseClientUpdateText('Спасибо!'), null)
  assert.equal(parseClientUpdateText(''), null)
  assert.equal(parseClientUpdateText('/lead'), null)
})

test('marker + target but empty body → missingFields:["update"]', () => {
  const r = parseClientUpdateText('обнови Анну')
  assert.equal(r.intent, 'update_client')
  assert.ok(r.missingFields.includes('update'))
})

test('guessClientQuery: after-prep / leading; excludes verbs + addresses', () => {
  assert.equal(guessClientQuery('у Анны бюджет'), 'Анны')
  assert.equal(guessClientQuery('обнови Анну'), 'Анну') // "Обнови" excluded, "Анну" picked
  assert.equal(guessClientQuery('Иван передумал'), 'Иван')
})

test('parser is pure: same input → same output', () => {
  const a = parseClientUpdateText('у Анны бюджет теперь 8 млн')
  const b = parseClientUpdateText('у Анны бюджет теперь 8 млн')
  assert.deepEqual(a, b)
})
