'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-DRAFT-PERSISTENCE-1 — the bot's durable draft client + the durable
// contract it relies on. We model a FAKE durable backend (a Map that survives
// across client instances) wired through a fake `crm`, so we can prove:
// exactly-once confirm, restart survival, cross-chat ownership — without a DB.

const { createDraftClient } = require('../src/draftClient')

// A tiny in-memory stand-in for the backend's telegram_drafts table + the exact
// lifecycle semantics the real backend implements (atomic claim, chatId scope).
function fakeBackend() {
  const rows = new Map() // id → { chatId, intent, status, executed }
  let writes = 0
  function route(path, opts) {
    const method = opts.method || 'GET'
    const body = opts.body ? JSON.parse(opts.body) : {}
    // POST /telegram/bot/drafts
    if (path === '/telegram/bot/drafts' && method === 'POST') {
      if (!rows.has(body.draftId)) rows.set(body.draftId, { chatId: String(body.chatId), intent: body.intent, status: 'pending', executed: 0 })
      return { draftId: body.draftId, status: rows.get(body.draftId).status }
    }
    const m = path.match(/^\/telegram\/bot\/drafts\/([^/]+)\/(confirm|cancel)$/)
    if (m && method === 'POST') {
      const id = decodeURIComponent(m[1])
      const action = m[2]
      const row = rows.get(id)
      if (!row || row.chatId !== String(body.chatId)) return { ok: false, status: 'unknown', message: 'Черновик не найден или устарел. Отправьте запрос заново.' } // cross-chat invisible
      if (action === 'confirm') {
        if (row.status !== 'pending') return { ok: false, status: row.status, message: 'Это действие уже подтверждено.' }
        row.status = 'confirmed' // atomic claim (single-threaded test)
        row.executed += 1
        writes += 1 // the CRM write happens exactly once, here
        return { ok: true, status: 'confirmed', message: '✅ Готово' }
      }
      if (action === 'cancel') {
        if (row.status === 'confirmed') return { ok: false, status: 'confirmed', message: 'Действие уже выполнено — отмена недоступна.' }
        row.status = 'cancelled'
        return { ok: true, status: 'cancelled', message: 'Черновик отменён.' }
      }
    }
    throw new Error(`unexpected route ${method} ${path}`)
  }
  return { rows, crm: async (path, opts = {}) => route(path, opts), writes: () => writes }
}

const PAYLOAD = { fullName: 'Анна', phone: '+79001112233' }

test('persist stores a pending draft via POST /telegram/bot/drafts', async () => {
  const be = fakeBackend()
  const client = createDraftClient(be.crm)
  const res = await client.persist({ chatId: '55', draftId: 'd1', intent: 'parse_lead', payload: PAYLOAD, expiresAt: new Date(2.6e12).toISOString() })
  assert.equal(res.draftId, 'd1')
  assert.equal(be.rows.get('d1').status, 'pending')
})

test('confirm executes exactly once; a second confirm does NOT write again', async () => {
  const be = fakeBackend()
  const client = createDraftClient(be.crm)
  await client.persist({ chatId: '55', draftId: 'd1', intent: 'parse_lead', payload: PAYLOAD, expiresAt: 'x' })
  const first = await client.confirm('d1', '55')
  assert.equal(first.ok, true)
  const second = await client.confirm('d1', '55') // double-tap / Telegram retry
  assert.equal(second.ok, false)
  assert.match(second.message, /уже подтверждено/)
  assert.equal(be.writes(), 1, 'CRM write happened exactly once')
})

test('restart survival: a draft persisted by one client confirms via a NEW client instance', async () => {
  const be = fakeBackend() // the durable store lives in the backend, not the client
  const before = createDraftClient(be.crm)
  await before.persist({ chatId: '7', draftId: 'd9', intent: 'create_task', payload: { title: 't' }, expiresAt: 'x' })
  // ...bot process restarts → a brand-new client (in-memory state gone). Backend still has the draft.
  const after = createDraftClient(be.crm)
  const res = await after.confirm('d9', '7')
  assert.equal(res.ok, true)
  assert.equal(be.writes(), 1)
})

test('cross-chat ownership: a draft cannot be confirmed from another chat', async () => {
  const be = fakeBackend()
  const client = createDraftClient(be.crm)
  await client.persist({ chatId: '111', draftId: 'd2', intent: 'parse_lead', payload: PAYLOAD, expiresAt: 'x' })
  const res = await client.confirm('d2', '999') // different chat
  assert.equal(res.ok, false)
  assert.equal(res.status, 'unknown')
  assert.equal(be.writes(), 0, 'no write for a foreign chat')
  // owner can still confirm
  const ok = await client.confirm('d2', '111')
  assert.equal(ok.ok, true)
})

test('cancel transitions pending→cancelled and blocks later confirm', async () => {
  const be = fakeBackend()
  const client = createDraftClient(be.crm)
  await client.persist({ chatId: '5', draftId: 'd3', intent: 'add_note', payload: { clientId: 'c1', noteText: 'x' }, expiresAt: 'x' })
  const c = await client.cancel('d3', '5')
  assert.equal(c.ok, true)
  const conf = await client.confirm('d3', '5')
  assert.equal(conf.ok, false)
  assert.equal(be.writes(), 0, 'cancelled draft never writes')
})

test('unknown/old draft id confirms safely (not found, no write)', async () => {
  const be = fakeBackend()
  const client = createDraftClient(be.crm)
  const res = await client.confirm('ghost', '5')
  assert.equal(res.ok, false)
  assert.match(res.message, /не найден или устарел/)
  assert.equal(be.writes(), 0)
})

test('client builds correct routes/bodies and exposes no secrets', () => {
  const calls = []
  const client = createDraftClient(async (path, opts) => { calls.push({ path, opts }); return {} })
  return Promise.all([
    client.persist({ chatId: '1', draftId: 'd', intent: 'parse_lead', payload: {}, expiresAt: 'x' }),
    client.confirm('d', '1'),
    client.cancel('d', '1'),
  ]).then(() => {
    assert.equal(calls[0].path, '/telegram/bot/drafts')
    assert.equal(calls[0].opts.method, 'POST')
    assert.equal(calls[1].path, '/telegram/bot/drafts/d/confirm')
    assert.equal(calls[2].path, '/telegram/bot/drafts/d/cancel')
    assert.ok(calls.every((c) => !/token|secret/i.test(c.opts.body || '')), 'no token/secret in any body')
  })
})

test('markPreviewSent posts an allowlisted preview_sent audit event (no secret)', async () => {
  const calls = []
  const client = createDraftClient(async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body) }); return { ok: true } })
  await client.markPreviewSent('d1', '55')
  assert.equal(calls[0].path, '/telegram/bot/drafts/d1/events')
  assert.equal(calls[0].body.eventType, 'preview_sent')
  assert.equal(calls[0].body.chatId, '55')
  assert.ok(!/token|secret/i.test(JSON.stringify(calls[0].body)))
})

test('createDraftClient requires a crm function', () => {
  assert.throws(() => createDraftClient(null), /requires a crm function/)
})
