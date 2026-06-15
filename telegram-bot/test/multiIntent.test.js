'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-MULTI-INTENT-DRAFTS-1 — pure multi-action detector. Real parsers, no network.
const { detectMultiIntentSegments, classifySegmentIntent } = require('../src/multiIntent')

const intents = (r) => (r ? r.map((x) => x.intent) : null)

test('lead + task in one message → two distinct actions', () => {
  const r = detectMultiIntentSegments('Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к на Чистопольской. Завтра в 18:00 позвони ему.')
  assert.deepEqual(intents(r), ['lead', 'task'])
})

test('single task message → null (not multi; single-owner pipeline handles it)', () => {
  assert.equal(detectMultiIntentSegments('Напомни завтра в 18:00 позвонить Тимуру по аренде'), null)
})

test('single lead message → null (not multi)', () => {
  assert.equal(detectMultiIntentSegments('Тимур Закиров +7 917 300 30 03 хочет снять 2к до 85к'), null)
})

test('one intent split across two sentences → null (no false multi)', () => {
  // seg2 "Бюджет вырос до 90к" is not an independent high-confidence action.
  assert.equal(detectMultiIntentSegments('Тимур хочет аренду до 85к. Бюджет вырос до 90к.'), null)
})

test('vague message → null', () => {
  assert.equal(detectMultiIntentSegments('ну там клиент вроде что-то хотел'), null)
})

test('two segments of the SAME type → null (≥2 DISTINCT types required, no over-engineering)', () => {
  // two task-like sentences → single distinct type → not multi (combined by the single flow).
  const r = detectMultiIntentSegments('Завтра в 18:00 позвони Анне. Завтра в 19:00 позвони Ивану.')
  assert.equal(r, null)
})

test('classifySegmentIntent: strong signals only', () => {
  assert.equal(classifySegmentIntent('Тимур Закиров +7 917 300 30 03 хочет аренду'), 'lead') // name+phone
  assert.equal(classifySegmentIntent('Завтра в 18:00 позвони ему'), 'task') // concrete date+time+title
  assert.equal(classifySegmentIntent('Бюджет вырос'), null) // no actionable signal
  assert.equal(classifySegmentIntent('пр'), null) // too short
})

test('empty / non-string input → null (safe)', () => {
  assert.equal(detectMultiIntentSegments(''), null)
  assert.equal(detectMultiIntentSegments(null), null)
  assert.equal(detectMultiIntentSegments(undefined), null)
})
