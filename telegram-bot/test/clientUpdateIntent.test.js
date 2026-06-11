'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — update_client intent handler + end-to-end
// draft lifecycle. Confirm writes ONLY via the injected crm to
// /telegram/bot/clients/update; cancel/expiry block it; ambiguity selection
// resolves the client. No provider/LLM/ledger.

const { buildUpdateClientIntent, renderClientUpdatePreview, validateClientUpdateDraft } = require('../src/clientUpdateIntent')
const {
  createDraftStore,
  createIntentRegistry,
  createDraftAction,
  handleDraftConfirm,
  handleDraftCancel,
  DRAFT_STATUS,
} = require('../src/draftActions')
const { buildAmbiguousLinkingState, attachAmbiguity, applyAmbiguousSelection } = require('../src/ambiguousLinking')

function setup(startMs = 1_000_000) {
  let t = startMs
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: (() => { let n = 0; return () => `u${++n}` })() })
  const registry = createIntentRegistry()
  registry.register('update_client', buildUpdateClientIntent())
  return { store, registry, clock: { set: (ms) => { t = ms } } }
}

const RESOLVED = {
  clientId: 'c1', clientName: 'Анна Иванова', clientQuery: 'Анны',
  updates: { budget: 8_000_000, status: 'Hot', noteText: 'район центр' }, rawText: 'у Анны бюджет теперь 8 млн',
}

test('preview shows client + structured changes summary', () => {
  const text = renderClientUpdatePreview(RESOLVED)
  assert.match(text, /Обновить клиента/)
  assert.match(text, /Клиент: Анна Иванова/)
  assert.match(text, /Бюджет: 8 млн ₽/)
  assert.match(text, /Статус: Горячий/)
  assert.match(text, /Заметка: район центр/)
  assert.ok(!/Нужно уточнить/.test(text))
})

test('preview shows "нужно уточнить" when client unresolved', () => {
  const text = renderClientUpdatePreview({ clientId: null, clientQuery: 'Анны', updates: { budget: 1 } })
  assert.match(text, /Нужно уточнить, какого клиента обновить/)
})

test('validate flags missing client + empty updates', () => {
  assert.deepEqual(validateClientUpdateDraft({ clientId: null, updates: {} }).missingFields, ['client', 'update'])
  assert.equal(validateClientUpdateDraft({ clientId: 'c1', updates: { status: 'Hot' } }).ok, true)
})

test('confirm updates via injected crm → /telegram/bot/clients/update (write only after confirm)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body), method: opts.method }); return { id: 'c1', fullName: 'Анна Иванова', status: 'Hot' } }
  const draft = createDraftAction(store, registry, { chatId: '55', intentType: 'update_client', payload: RESOLVED })
  assert.equal(calls.length, 0) // no write before confirm
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.equal(calls.length, 1) // EXACTLY one CRM write
  assert.equal(calls[0].path, '/telegram/bot/clients/update')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].body.clientId, 'c1')
  assert.deepEqual(calls[0].body.updates, { budget: 8_000_000, status: 'Hot', noteText: 'район центр' })
  assert.match(res.message, /Клиент обновлён/)
})

test('cancel prevents the update', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'update_client', payload: RESOLVED })
  handleDraftCancel(store, draft.id)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, false)
  assert.equal(writes, 0)
})

test('expired draft prevents the update (no crm call)', async () => {
  const { store, registry, clock } = setup(0)
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'update_client', payload: RESOLVED })
  clock.set(31 * 60 * 1000)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0)
})

test('a backend error during confirm fails safely (no raw error leaked)', async () => {
  const { store, registry } = setup()
  const fakeCrm = async () => { throw new Error('500 secret backend detail') }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'update_client', payload: RESOLVED })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret backend detail/.test(res.message))
})

test('executor refuses when client unresolved (defense in depth, no write)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'update_client', payload: { clientId: null, updates: { status: 'Hot' } } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})

test('executor refuses when there are no updates (no write)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'update_client', payload: { clientId: 'c1', updates: {} } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})

test('ambiguity selection resolves the client, then confirm writes once', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push(JSON.parse(opts.body)); return { fullName: 'Анна Петрова' } }
  const draft = createDraftAction(store, registry, {
    chatId: '7', intentType: 'update_client',
    payload: { clientId: null, clientName: null, clientQuery: 'Анны', updates: { status: 'Hot' } },
  })
  const state = buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: [{ id: 'c1', fullName: 'Анна Иванова' }, { id: 'c2', fullName: 'Анна Петрова' }], allowNone: false })
  attachAmbiguity(draft, state)
  const applied = applyAmbiguousSelection(draft, { entityType: 'client', selectedId: 'c2' })
  assert.equal(applied.ok, true)
  assert.equal(draft.payload.clientId, 'c2')
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].clientId, 'c2')
})

test('intent module references no provider/ledger/gateway', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'clientUpdateIntent.js'), 'utf8')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'fetch(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `clientUpdateIntent must not reference ${banned}`)
  }
})
