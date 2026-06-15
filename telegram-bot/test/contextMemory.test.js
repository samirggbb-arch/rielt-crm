'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-CONTEXT-MEMORY-1 — pure same-message context-reference detector. No network, no state.
const { hasContextReference } = require('../src/contextMemory')

test('pronoun "ему" / "ей" → context reference', () => {
  assert.equal(hasContextReference('Завтра в 18:00 позвони ему'), true)
  assert.equal(hasContextReference('Напиши ей сегодня'), true)
  assert.equal(hasContextReference('позвони ему же завтра'), true)
})

test('"по нему" / "по ней" / "по этой сделке" → context reference', () => {
  assert.equal(hasContextReference('подготовь документы по нему'), true)
  assert.equal(hasContextReference('перезвони по ней'), true)
  assert.equal(hasContextReference('собери оплату по этой сделке'), true)
})

test('"этому клиенту" / "этому лиду" → context reference', () => {
  assert.equal(hasContextReference('отправь подборку этому клиенту'), true)
  assert.equal(hasContextReference('напомни по этому лиду'), true)
})

test('"туда же" / "тот же объект" → context reference', () => {
  assert.equal(hasContextReference('организуй показ туда же'), true)
  assert.equal(hasContextReference('запиши на тот же объект'), true)
  assert.equal(hasContextReference('покажи по тому же объекту'), true)
})

test('explicit name / no pronoun → NOT a context reference (no silent inheritance)', () => {
  assert.equal(hasContextReference('Завтра в 18:00 позвони Азату'), false)
  assert.equal(hasContextReference('Поставь показ Тимуру завтра'), false)
  assert.equal(hasContextReference('Напомни купить молоко'), false)
})

test('no false positive inside longer words (word-boundary guarded)', () => {
  // "емуляция"/"ейский"-style substrings must not trigger; cyrillic letter boundaries.
  assert.equal(hasContextReference('проверь территорию'), false)
  assert.equal(hasContextReference('обнови музей'), false)
})

test('empty / non-string input → false (safe)', () => {
  assert.equal(hasContextReference(''), false)
  assert.equal(hasContextReference(null), false)
  assert.equal(hasContextReference(undefined), false)
})
