import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeRuPhone, matchClientsByNormalizedPhone } from '../src/utils/phone'

// AI-LEAD-PHONE-NORMALIZED-DEDUPE-1 — pure normalization + matching (no DB, no provider).

const CANON = '79173003003'

test('every common RU format collapses to ONE canonical key', () => {
  for (const v of [
    '+7 917 300 30 03',
    '8 917 300 30 03',
    '7 917 300 30 03',
    '917 300 30 03',
    '+79173003003',
    '89173003003',
    '79173003003',
    '8 (917) 300-30-03',
    '+7 (917) 300 30 03',
  ]) {
    assert.equal(normalizeRuPhone(v), CANON, `failed for ${v}`)
  }
})

test('unsupported / unsafe inputs → null (caller keeps existing behavior)', () => {
  assert.equal(normalizeRuPhone('+1 202 555 0123'), null) // US 11 digits starting 1
  assert.equal(normalizeRuPhone('12345'), null)
  assert.equal(normalizeRuPhone(''), null)
  assert.equal(normalizeRuPhone(null), null)
  assert.equal(normalizeRuPhone(undefined), null)
  assert.equal(normalizeRuPhone('not a phone'), null)
  assert.equal(normalizeRuPhone('900000000000'), null) // 12 digits
})

test('+7 incoming matches an existing +7 stored', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+79173003003' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '+7 917 300 30 03').map((c) => c.id), ['a'])
})

test('8-prefixed incoming matches an existing +7 stored', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+79173003003' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '8 917 300 30 03').map((c) => c.id), ['a'])
})

test('+7 incoming matches an existing 8-prefixed stored', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '8 917 300 30 03' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '+79173003003').map((c) => c.id), ['a'])
})

test('10-digit incoming matches an existing +7 stored', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+79173003003' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '9173003003').map((c) => c.id), ['a'])
})

test('8917… incoming matches an existing +7917… stored', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+7 917 300 30 03' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '89173003003').map((c) => c.id), ['a'])
})

test('phone match ignores name entirely (phone beats name mismatch)', () => {
  const clients = [{ id: 'a', fullName: 'Совсем Другое Имя', phone: '8 917 300 30 03' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '+79173003003').map((c) => c.id), ['a'])
})

test('multiple stored clients with the same normalized phone → all returned (caller asks ambiguity)', () => {
  const clients = [
    { id: 'a', fullName: 'Тимур', phone: '+79173003003' },
    { id: 'b', fullName: 'Тимур (дубль)', phone: '8 917 300 30 03' },
  ]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '7 917 300 30 03').map((c) => c.id).sort(), ['a', 'b'])
})

test('no normalized phone match → empty (fallback to name dedupe)', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+79173003003' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '+7 999 111 22 33'), [])
})

test('unsupported query → empty (never matches; caller keeps name search)', () => {
  const clients = [{ id: 'a', fullName: 'Тимур', phone: '+79173003003' }]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, 'Тимур'), [])
})

test('null/garbage stored phones are skipped safely', () => {
  const clients = [
    { id: 'a', fullName: 'A', phone: null },
    { id: 'b', fullName: 'B', phone: 'нет' },
    { id: 'c', fullName: 'C', phone: '+79173003003' },
  ]
  assert.deepEqual(matchClientsByNormalizedPhone(clients, '89173003003').map((c) => c.id), ['c'])
})
