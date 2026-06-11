'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-ADD-NOTE-1 — deterministic note parser unit tests (no provider/LLM/network/ledger).

const { parseNoteText } = require('../src/textToNote')

test('parses "заметка по Анне: ..." as a client note', () => {
  const r = parseNoteText('заметка по Анне: хочет новостройку, бюджет до 8 млн')
  assert.equal(r.intent, 'add_note')
  assert.equal(r.entityType, 'client')
  assert.equal(r.targetQuery, 'Анне')
  assert.equal(r.noteText, 'хочет новостройку, бюджет до 8 млн')
  assert.deepEqual(r.missingFields, [])
})

test('parses "запиши по Анне, что ..." as a client note (что-separator)', () => {
  const r = parseNoteText('запиши по Анне, что не любит первые этажи')
  assert.equal(r.entityType, 'client')
  assert.equal(r.targetQuery, 'Анне')
  assert.equal(r.noteText, 'не любит первые этажи')
})

test('parses "добавь заметку клиент Иван: ..." as a client note', () => {
  const r = parseNoteText('добавь заметку клиент Иван: перезвонить после обеда, жена выбирает район')
  assert.equal(r.entityType, 'client')
  assert.equal(r.targetQuery, 'Иван')
  assert.match(r.noteText, /перезвонить после обеда/)
})

test('parses a property note ("по объекту …:")', () => {
  const r = parseNoteText('по объекту Чистопольская 12: собственник готов торговаться')
  assert.equal(r.entityType, 'property')
  assert.match(r.targetQuery, /Чистопольская 12/)
  assert.equal(r.noteText, 'собственник готов торговаться')
})

test('parses a deal note ("заметка по сделке с Марией:")', () => {
  const r = parseNoteText('заметка по сделке с Марией: ипотека одобрена')
  assert.equal(r.entityType, 'deal')
  assert.equal(r.targetQuery, 'Марией')
  assert.equal(r.noteText, 'ипотека одобрена')
})

test('extracts noteText after the colon (everything after the first colon)', () => {
  const r = parseNoteText('заметка по Анне: позвонить в 12:30, важно')
  assert.equal(r.noteText, 'позвонить в 12:30, важно') // first colon splits; later colons kept
})

test('does NOT hijack a pure task message', () => {
  assert.equal(parseNoteText('завтра в 12 позвонить Анне'), null)
  assert.equal(parseNoteText('напомни сегодня в 18 отправить подборку'), null)
})

test('does NOT hijack an inbound lead with phone/budget', () => {
  assert.equal(parseNoteText('Анна, ищет 2к квартиру до 70 тысяч, телефон +79001234567'), null)
  assert.equal(parseNoteText('Клиент хочет снять студию до 45к'), null)
})

test('non-note chatter returns null', () => {
  assert.equal(parseNoteText('Привет, как дела?'), null)
  assert.equal(parseNoteText('Спасибо!'), null)
  assert.equal(parseNoteText(''), null)
  assert.equal(parseNoteText('/lead'), null)
})

test('missing note body is represented in missingFields', () => {
  const r = parseNoteText('добавь заметку по Анне')
  assert.ok(r.missingFields.includes('noteText')) // no ":" / "что" → unclear body
})

test('rawText preserved (audit) and capped', () => {
  const long = 'заметка по Анне: ' + 'x'.repeat(800)
  const r = parseNoteText(long)
  assert.ok(r.rawText.length <= 500)
  assert.ok(r.noteText.length <= 2000)
})

test('parser is pure: same input → same output', () => {
  const a = parseNoteText('заметка по Анне: тест')
  const b = parseNoteText('заметка по Анне: тест')
  assert.deepEqual(a, b)
})
