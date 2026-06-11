'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-ADD-NOTE-1 — add_note intent handler + end-to-end draft lifecycle.
// Confirm writes ONLY via the injected crm to /telegram/bot/notes; cancel/expiry
// block it; ambiguity selection resolves the client. No provider/LLM/ledger.

const { buildAddNoteIntent, renderAddNotePreview, validateAddNoteDraft } = require('../src/noteIntent')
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
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: (() => { let n = 0; return () => `n${++n}` })() })
  const registry = createIntentRegistry()
  registry.register('add_note', buildAddNoteIntent())
  return { store, registry, clock: { set: (ms) => { t = ms } } }
}

const RESOLVED = { entityType: 'client', clientId: 'c1', clientName: 'Анна Иванова', noteText: 'хочет новостройку', rawText: 'заметка по Анне: хочет новостройку', targetQuery: 'Анна' }

test('preview shows type, target, note (resolved)', () => {
  const text = renderAddNotePreview(RESOLVED)
  assert.match(text, /Добавить заметку/)
  assert.match(text, /Тип: клиент/)
  assert.match(text, /К кому\/чему: Анна Иванова/)
  assert.match(text, /Заметка: хочет новостройку/)
  assert.ok(!/Нужно уточнить/.test(text))
})

test('preview shows "нужно уточнить" when target unresolved', () => {
  const text = renderAddNotePreview({ entityType: 'client', clientId: null, targetQuery: 'Анна', noteText: 'тест' })
  assert.match(text, /К кому\/чему: Анна/)
  assert.match(text, /Нужно уточнить, к кому привязать/)
})

test('validate flags missing note + unresolved target', () => {
  assert.deepEqual(validateAddNoteDraft({ clientId: null, noteText: '' }).missingFields, ['noteText', 'target'])
  assert.equal(validateAddNoteDraft({ clientId: 'c1', noteText: 'ok' }).ok, true)
})

test('confirm adds the note via injected crm → /telegram/bot/notes (write only after confirm)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body), method: opts.method }); return { entityType: 'client', id: 'c1', name: 'Анна Иванова' } }
  const draft = createDraftAction(store, registry, { chatId: '55', intentType: 'add_note', payload: RESOLVED })
  assert.equal(calls.length, 0) // no write before confirm
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.equal(calls.length, 1) // EXACTLY one CRM write
  assert.equal(calls[0].path, '/telegram/bot/notes')
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(calls[0].body, { chatId: '55', entityType: 'client', entityId: 'c1', noteText: 'хочет новостройку', rawText: 'заметка по Анне: хочет новостройку' })
  assert.match(res.message, /Заметка добавлена/)
})

test('cancel prevents note creation', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'add_note', payload: RESOLVED })
  handleDraftCancel(store, draft.id)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, false)
  assert.equal(writes, 0)
})

test('expired draft prevents note creation (no crm call)', async () => {
  const { store, registry, clock } = setup(0)
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'add_note', payload: RESOLVED })
  clock.set(31 * 60 * 1000)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0)
})

test('a backend error during confirm fails safely (no raw error leaked)', async () => {
  const { store, registry } = setup()
  const fakeCrm = async () => { throw new Error('500 secret backend detail') }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'add_note', payload: RESOLVED })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret backend detail/.test(res.message))
})

test('executor refuses when the target is unresolved (defense in depth, no write)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'add_note', payload: { entityType: 'client', clientId: null, noteText: 'тест', targetQuery: 'Анна' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})

test('ambiguity selection resolves the client, then confirm writes once', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push(JSON.parse(opts.body)); return { name: 'Анна Иванова' } }
  const draft = createDraftAction(store, registry, {
    chatId: '7', intentType: 'add_note',
    payload: { entityType: 'client', clientId: null, clientName: null, noteText: 'ипотека одобрена', targetQuery: 'Анна' },
  })
  const state = buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: [{ id: 'c1', fullName: 'Анна Иванова' }, { id: 'c2', fullName: 'Анна Петрова' }], allowNone: false })
  attachAmbiguity(draft, state)
  // user picks c2
  const applied = applyAmbiguousSelection(draft, { entityType: 'client', selectedId: 'c2' })
  assert.equal(applied.ok, true)
  assert.equal(draft.payload.clientId, 'c2')
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].entityId, 'c2')
})

test('intent module references no provider/ledger/gateway', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'noteIntent.js'), 'utf8')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'fetch(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `noteIntent must not reference ${banned}`)
  }
})
