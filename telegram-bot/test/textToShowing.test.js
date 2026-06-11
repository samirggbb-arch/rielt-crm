'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-CREATE-SHOWING-1 — deterministic showing parser unit tests (no provider/LLM/network/ledger).

const { parseShowingText, guessClientQuery, guessPropertyQuery } = require('../src/textToShowing')

// Fixed clock: Tue 2026-06-09 10:00 local.
const NOW = new Date(2026, 5, 9, 10, 0, 0)

test('parses "завтра в 15:00 показ Анне на Чистопольской 12"', () => {
  const r = parseShowingText('завтра в 15:00 показ Анне на Чистопольской 12', { now: NOW })
  assert.equal(r.intent, 'create_showing')
  assert.equal(r.clientQuery, 'Анне')
  assert.match(r.propertyQuery, /Чистопольской 12/)
  assert.equal(r.dateText, 'завтра')
  assert.equal(r.timeText, '15:00')
  assert.ok(r.dueAt)
  const d = new Date(r.dueAt)
  assert.equal(d.getDate(), 10)
  assert.equal(d.getHours(), 15)
  assert.deepEqual(r.missingFields, [])
})

test('parses "назначь просмотр Марии завтра 14:30" (HH:MM without "в")', () => {
  const r = parseShowingText('назначь просмотр Марии завтра 14:30', { now: NOW })
  assert.equal(r.clientQuery, 'Марии')
  assert.equal(r.timeText, '14:30')
  assert.equal(r.dateText, 'завтра')
  assert.ok(r.dueAt)
})

test('parses today + "в 18" (HH without minutes)', () => {
  const r = parseShowingText('показ клиенту Ивану сегодня в 18 на объекте Декабристов', { now: NOW })
  assert.equal(r.clientQuery, 'Ивану')
  assert.equal(r.dateText, 'сегодня')
  assert.equal(r.timeText, '18:00')
  assert.match(r.propertyQuery, /Декабристов/)
})

test('parses a weekday ("на пятницу 16:00")', () => {
  const r = parseShowingText('запланируй показ по Анне на пятницу 16:00, объект Чистопольская', { now: NOW })
  assert.equal(r.dateText, 'пятница')
  assert.equal(r.timeText, '16:00')
  assert.ok(r.dueAt)
  const d = new Date(r.dueAt)
  assert.equal(d.getDay(), 5) // Friday
  assert.equal(d.getHours(), 16)
})

test('extracts client + property from "показ завтра в 12, клиент Анна, объект ЖК Весна"', () => {
  const r = parseShowingText('показ завтра в 12, клиент Анна, объект ЖК Весна', { now: NOW })
  assert.equal(r.clientQuery, 'Анна')
  assert.equal(r.timeText, '12:00')
  assert.ok(r.propertyQuery && /Весна/.test(r.propertyQuery))
})

test('does NOT hijack a pure task message ("показать" is not a trigger)', () => {
  assert.equal(parseShowingText('завтра в 12 позвонить Анне', { now: NOW }), null)
  assert.equal(parseShowingText('напомни завтра показать подборку', { now: NOW }), null)
})

test('does NOT hijack an inbound lead message', () => {
  assert.equal(parseShowingText('Анна, ищет 2к квартиру до 70 тысяч, +79001234567', { now: NOW }), null)
})

test('does NOT hijack an add-note message', () => {
  assert.equal(parseShowingText('заметка по Анне: хочет новостройку', { now: NOW }), null)
})

test('non-showing chatter returns null', () => {
  assert.equal(parseShowingText('Привет, как дела?', { now: NOW }), null)
  assert.equal(parseShowingText('', { now: NOW }), null)
  assert.equal(parseShowingText('/today', { now: NOW }), null)
})

test('showing trigger but no date/time/client → missingFields (no dueAt)', () => {
  const r = parseShowingText('показ', { now: NOW })
  assert.equal(r.intent, 'create_showing')
  assert.equal(r.dueAt, null)
  assert.ok(r.missingFields.includes('date'))
  assert.ok(r.missingFields.includes('time'))
  assert.ok(r.missingFields.includes('client'))
})

test('house number is not mistaken for a time', () => {
  const r = parseShowingText('показ Анне на Чистопольской 12 завтра в 15', { now: NOW })
  assert.equal(r.timeText, '15:00') // "12" (house) not picked; "в 15" is the time
})

test('parser is pure: same input → same output', () => {
  const a = parseShowingText('завтра в 15 показ Анне', { now: NOW })
  const b = parseShowingText('завтра в 15 показ Анне', { now: NOW })
  assert.deepEqual(a, b)
})

test('guessClientQuery / guessPropertyQuery helpers', () => {
  assert.equal(guessClientQuery('показ клиенту Ивану завтра'), 'Ивану')
  assert.equal(guessClientQuery('показ на пятницу'), null)
  assert.match(guessPropertyQuery('на объекте Декабристов 5'), /Декабристов/)
})
