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

// ── TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — short showing phrases are recognized ──────
// Live bug: "Начать показ Артему" / "Показ Антону завтра" failed with a generic
// "Не разобрал показ". The parser DOES recognize the intent (date/time may be missing);
// the bot handler must then ask a SPECIFIC clarification, not fail.
test('short showing commands are recognized as showing intent (date/time may be missing)', () => {
  const a = parseShowingText('Начать показ Артему', { now: NOW })
  assert.equal(a.intent, 'create_showing')
  assert.equal(a.clientQuery, 'Артему')
  assert.equal(a.dueAt, null)
  assert.deepEqual(a.missingFields.sort(), ['date', 'time'])

  const b = parseShowingText('Показ Антону завтра', { now: NOW })
  assert.equal(b.intent, 'create_showing')
  assert.equal(b.clientQuery, 'Антону')
  assert.equal(b.dateText, 'завтра')
  assert.equal(b.dueAt, null) // time still missing
  assert.deepEqual(b.missingFields, ['time'])

  // Full date+time still parses end-to-end.
  const c = parseShowingText('Показ Анне завтра в 15:00', { now: NOW })
  assert.ok(c.dueAt)
  assert.deepEqual(c.missingFields, [])

  const d = parseShowingText('назначь просмотр Ивану сегодня в 18', { now: NOW })
  assert.equal(d.clientQuery, 'Ивану')
  assert.ok(d.dueAt)

  // Chatter is NOT a showing.
  assert.equal(parseShowingText('Привет, как дела?', { now: NOW }), null)
})

// bot.js wiring: the handler asks SPECIFIC clarifications + reuses the showing-date
// pending flow, and the generic "Не разобрал показ" is gone.
test('bot.js showing handler gives specific clarifications, not a generic fail', () => {
  const fs = require('node:fs'); const path = require('node:path')
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  assert.ok(!/Не разобрал показ/.test(src), 'generic "Не разобрал показ" removed')
  assert.ok(/SHOWING_CLIENT_CLARIFY_TEXT/.test(src) && /Кому показываем объект/.test(src), 'asks for the client specifically')
  assert.ok(/SHOWING_DATETIME_CLARIFY_TEXT/.test(src) && /Когда показать объект/.test(src), 'asks for date/time specifically')
  // Intent recognized + deal resolved + missing date/time → reuse the showing-date pending flow.
  const fn = src.slice(src.indexOf('async function maybeHandleTextToShowing'), src.indexOf('async function maybeHandleTextToClientUpdate'))
  assert.ok(/if \(!parsed\.clientQuery\)/.test(fn), 'missing client handled before deal search')
  assert.ok(/if \(!parsed\.dueAt\)[\s\S]*?showingStates\.set\(chatId, \{ dealId:/.test(fn), 'missing date/time → showing-date pending flow')
})
