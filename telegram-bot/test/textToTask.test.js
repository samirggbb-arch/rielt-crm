'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-TEXT-TO-TASK-1 — deterministic parser unit tests (no provider/LLM).

const { parseTextToTask, guessClientName } = require('../src/textToTask')

// Fixed clock: Tue 2026-06-09 10:00 local.
const NOW = new Date(2026, 5, 9, 10, 0, 0)

test('parses "завтра в 12 позвонить Анне" → task with date+time+client guess', () => {
  const r = parseTextToTask('завтра в 12 позвонить Анне', { now: NOW })
  assert.equal(r.ok, true)
  assert.equal(r.intentType, 'create_task')
  assert.match(r.title, /позвонить Анне/i)
  assert.equal(r.dateLabel, 'завтра')
  assert.equal(r.timeLabel, '12:00')
  assert.equal(r.clientNameGuess, 'Анне')
  assert.ok(r.dueAt) // both date + time → concrete dueAt
  const d = new Date(r.dueAt)
  assert.equal(d.getDate(), 10)
  assert.equal(d.getHours(), 12)
  assert.deepEqual(r.missingFields, [])
})

test('parses "сегодня в 18 написать Марии"', () => {
  const r = parseTextToTask('сегодня в 18 написать Марии', { now: NOW })
  assert.equal(r.ok, true)
  assert.equal(r.dateLabel, 'сегодня')
  assert.equal(r.timeLabel, '18:00')
  assert.equal(r.clientNameGuess, 'Марии')
})

test('parses "напомни завтра в 15:30 отправить подборку Илье"', () => {
  const r = parseTextToTask('напомни завтра в 15:30 отправить подборку Илье', { now: NOW })
  assert.equal(r.ok, true)
  assert.equal(r.timeLabel, '15:30')
  assert.match(r.title, /отправить подборку/i)
  assert.equal(r.clientNameGuess, 'Илье')
  assert.equal(r.confidence, 'high') // explicit trigger "напомни"
})

test('trigger without time marks missingFields:["time"] and no dueAt', () => {
  const r = parseTextToTask('создай задачу: подготовить документы', { now: NOW })
  assert.equal(r.ok, true)
  assert.match(r.title, /подготовить документы/i)
  assert.equal(r.dueAt, null)
  assert.ok(r.missingFields.includes('time'))
})

test('street address is NOT mistaken for a client name', () => {
  const r = parseTextToTask('завтра в 12 позвонить Анне по квартире на Чистопольской', { now: NOW })
  assert.equal(r.clientNameGuess, 'Анне') // not "Чистопольской"
  assert.ok(r.propertyHint && /Чистопольской/.test(r.propertyHint))
})

test('non-task message returns null (does not hijack other flows)', () => {
  assert.equal(parseTextToTask('Привет, как дела?', { now: NOW }), null)
  assert.equal(parseTextToTask('Спасибо!', { now: NOW }), null)
  assert.equal(parseTextToTask('/today', { now: NOW }), null)
})

test('lead-like message (verb+date but budget/area) is NOT captured as a task', () => {
  const lead = 'Хочу снять квартиру завтра, бюджет 60 тыс, район центр, 2 комнаты, позвонить можно вечером'
  assert.equal(parseTextToTask(lead, { now: NOW }), null)
})

test('explicit trigger still wins even if lead-ish words appear', () => {
  const r = parseTextToTask('напомни завтра в 10 обсудить бюджет с клиентом', { now: NOW })
  assert.equal(r.ok, true) // explicit "напомни" → not blocked by the lead guard
})

test('trigger with no usable title → clarification (no draft)', () => {
  const r = parseTextToTask('напомни', { now: NOW })
  assert.equal(r.needsClarification, true)
  assert.ok(!r.ok)
})

test('guessClientName: verb-adjacent capitalized word wins; addresses excluded', () => {
  assert.equal(guessClientName('позвонить Анне по адресу на Ленина'), 'Анне')
  assert.equal(guessClientName('съездить на Тверскую'), null) // after location prep → excluded
})

test('rawText is preserved (audit) but title excludes date/time tokens', () => {
  const r = parseTextToTask('напомни завтра в 9 позвонить Петру', { now: NOW })
  assert.equal(r.rawText, 'напомни завтра в 9 позвонить Петру')
  assert.ok(!/завтра/i.test(r.title) && !/\bв 9\b/i.test(r.title))
})
