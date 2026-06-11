'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-CREATE-SHOWING-1 — create_showing intent handler + end-to-end draft
// lifecycle. Confirm writes ONLY via the injected crm to /telegram/bot/showings;
// cancel/expiry block it; ambiguity selection resolves the deal. No provider/LLM/ledger.

const { buildCreateShowingIntent, renderShowingPreview, validateShowingDraft } = require('../src/showingIntent')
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
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: (() => { let n = 0; return () => `s${++n}` })() })
  const registry = createIntentRegistry()
  registry.register('create_showing', buildCreateShowingIntent())
  return { store, registry, clock: { set: (ms) => { t = ms } } }
}

const RESOLVED = {
  dealId: 'd1', dealName: 'Анна Иванова · Чистопольская 12', scheduledAt: '2026-06-10T15:00:00.000Z',
  dateText: 'завтра', timeText: '15:00', clientQuery: 'Анне', propertyQuery: 'Чистопольская 12', comment: 'Объект: Чистопольская 12',
}

test('preview shows client, property, date, time, comment', () => {
  const text = renderShowingPreview(RESOLVED)
  assert.match(text, /Создать показ/)
  assert.match(text, /Клиент: Анна Иванова · Чистопольская 12/)
  assert.match(text, /Объект\/адрес: Чистопольская 12/)
  assert.match(text, /Дата: завтра/)
  assert.match(text, /Время: 15:00/)
  assert.match(text, /Комментарий: Объект: Чистопольская 12/)
  assert.ok(!/Нужно уточнить/.test(text))
})

test('preview shows "нужно уточнить" when deal unresolved', () => {
  const text = renderShowingPreview({ clientQuery: 'Анне', dateText: 'завтра', timeText: '15:00', scheduledAt: 'x', dealId: null })
  assert.match(text, /Нужно уточнить, к какой сделке привязать/)
})

test('validate flags missing deal + datetime', () => {
  assert.deepEqual(validateShowingDraft({ dealId: null, scheduledAt: null }).missingFields, ['deal', 'datetime'])
  assert.equal(validateShowingDraft({ dealId: 'd1', scheduledAt: 'x' }).ok, true)
})

test('confirm creates the showing via injected crm → /telegram/bot/showings (write only after confirm)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body), method: opts.method }); return { id: 'sh1' } }
  const draft = createDraftAction(store, registry, { chatId: '55', intentType: 'create_showing', payload: RESOLVED })
  assert.equal(calls.length, 0) // no write before confirm
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.equal(calls.length, 1) // EXACTLY one CRM write
  assert.equal(calls[0].path, '/telegram/bot/showings')
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(calls[0].body, { chatId: '55', dealId: 'd1', scheduledAt: '2026-06-10T15:00:00.000Z', notes: 'Объект: Чистопольская 12' })
  assert.match(res.message, /Показ создан/)
})

test('cancel prevents showing creation', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_showing', payload: RESOLVED })
  handleDraftCancel(store, draft.id)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, false)
  assert.equal(writes, 0)
})

test('expired draft prevents showing creation (no crm call)', async () => {
  const { store, registry, clock } = setup(0)
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_showing', payload: RESOLVED })
  clock.set(31 * 60 * 1000)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0)
})

test('a backend error during confirm fails safely (no raw error leaked)', async () => {
  const { store, registry } = setup()
  const fakeCrm = async () => { throw new Error('500 secret backend detail') }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_showing', payload: RESOLVED })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret backend detail/.test(res.message))
})

test('executor refuses when the deal is unresolved (defense in depth, no write)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_showing', payload: { dealId: null, scheduledAt: 'x', clientQuery: 'Анна' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})

test('ambiguity selection resolves the deal, then confirm writes once', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push(JSON.parse(opts.body)); return { id: 'sh1' } }
  const draft = createDraftAction(store, registry, {
    chatId: '7', intentType: 'create_showing',
    payload: { dealId: null, dealName: null, scheduledAt: '2026-06-10T15:00:00.000Z', dateText: 'завтра', timeText: '15:00', clientQuery: 'Анна', comment: null },
  })
  const state = buildAmbiguousLinkingState({ entityType: 'deal', query: 'Анна', candidates: [{ id: 'd1', label: 'Анна · Ленина' }, { id: 'd2', label: 'Анна · Мира' }], allowNone: false })
  attachAmbiguity(draft, state)
  const applied = applyAmbiguousSelection(draft, { entityType: 'deal', selectedId: 'd2' })
  assert.equal(applied.ok, true)
  assert.equal(draft.payload.dealId, 'd2')
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].dealId, 'd2')
})

test('intent module references no provider/ledger/gateway', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'showingIntent.js'), 'utf8')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'fetch(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `showingIntent must not reference ${banned}`)
  }
})
