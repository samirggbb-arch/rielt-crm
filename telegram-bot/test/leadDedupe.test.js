'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-FALLBACK-LEAD-DEDUPE-1 — shared lead-dedupe search over an injected `crm`.
const { resolveLeadDupeCandidates } = require('../src/leadDedupe')

const makeCrm = (byPath) => async (path) => {
  for (const [needle, value] of Object.entries(byPath)) {
    if (path.includes(needle)) return value
  }
  return { clients: [] }
}

test('phone match is tried FIRST and short-circuits the name search', async () => {
  const calls = []
  const crm = async (path) => {
    calls.push(path)
    if (path.includes('%2B7')) return { clients: [{ id: 'c1', fullName: 'Тимур' }] }
    return { clients: [] }
  }
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: '+79173003003', fullName: 'Тимур' })
  assert.equal(r.length, 1)
  assert.equal(r[0].id, 'c1')
  assert.equal(calls.length, 1, 'name search skipped once phone matched')
})

test('falls back to name search when phone finds nothing', async () => {
  const calls = []
  const crm = async (path) => {
    calls.push(path)
    if (path.includes('q=%D0%A2')) return { clients: [{ id: 'c2', fullName: 'Тимур' }] } // q=Т…
    return { clients: [] }
  }
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: '+70000000000', fullName: 'Тимур' })
  assert.equal(r.length, 1)
  assert.equal(r[0].id, 'c2')
  assert.equal(calls.length, 2, 'phone search ran first, then name')
})

test('multiple matches are returned as-is (caller decides ambiguity)', async () => {
  const crm = makeCrm({ 'clients/search': { clients: [{ id: 'a' }, { id: 'b' }] } })
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: '+79173003003', fullName: 'Тимур' })
  assert.equal(r.length, 2)
})

test('no match → empty array (normal new-lead path)', async () => {
  const crm = makeCrm({ 'clients/search': { clients: [] } })
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: '+79173003003', fullName: 'Азат' })
  assert.deepEqual(r, [])
})

test('transport error degrades to [] (safe), never throws', async () => {
  const crm = async () => { throw new Error('network down') }
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: '+79173003003', fullName: 'Тимур' })
  assert.deepEqual(r, [])
})

test('name-only (no phone) still searches by name', async () => {
  const crm = makeCrm({ 'clients/search': { clients: [{ id: 'c3' }] } })
  const r = await resolveLeadDupeCandidates({ crm, chatId: '42', phone: null, fullName: 'Тимур' })
  assert.equal(r.length, 1)
})

test('missing crm / chatId → [] (defensive)', async () => {
  assert.deepEqual(await resolveLeadDupeCandidates({ crm: null, chatId: '42', phone: '+7', fullName: 'X' }), [])
  assert.deepEqual(await resolveLeadDupeCandidates({ crm: async () => ({}), chatId: '', phone: '+7', fullName: 'X' }), [])
})
