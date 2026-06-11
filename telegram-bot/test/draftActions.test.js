'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-DRAFT-ACTION-FLOW-1 — unit tests for the pure draft/confirmation
// infrastructure. No network, no Telegram/CRM/provider call.

const {
  DRAFT_STATUS,
  KNOWN_INTENTS,
  TEST_NOOP_INTENT,
  EDIT_PLACEHOLDER_TEXT,
  buildDraftCallback,
  parseDraftCallback,
  draftConfirmKeyboard,
  createIntentRegistry,
  createDraftStore,
  createDraftAction,
  renderDraftPreview,
  handleDraftConfirm,
  handleDraftCancel,
  handleDraftEdit,
  registerTestNoopIntent,
} = require('../src/draftActions')

// Deterministic store: fixed clock + incrementing ids.
function makeStore(startMs = 1_000_000) {
  let t = startMs
  let n = 0
  const clock = { set: (ms) => { t = ms } }
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: () => `d${++n}` })
  return { store, clock }
}
function makeRegistry() {
  return registerTestNoopIntent(createIntentRegistry())
}

// ── Callback namespace safety ─────────────────────────────────────────────────

test('callback data is namespaced, length-safe, and round-trips', () => {
  const cb = buildDraftCallback('confirm', 'abc123')
  assert.equal(cb, 'draft:confirm:abc123')
  assert.ok(Buffer.byteLength(cb, 'utf8') <= 64)
  assert.deepEqual(parseDraftCallback(cb), { ns: 'draft', action: 'confirm', draftId: 'abc123' })
})

test('parseDraftCallback rejects foreign / malformed / unsafe callback data', () => {
  assert.equal(parseDraftCallback('lead:cancel'), null) // wrong shape/ns
  assert.equal(parseDraftCallback('draft:explode:x'), null) // action not in allowlist
  assert.equal(parseDraftCallback('draft:confirm:'), null) // empty id
  assert.equal(parseDraftCallback('draft:confirm:bad id!'), null) // unsafe chars
  assert.equal(parseDraftCallback('draft:confirm:a:b'), null) // too many parts
  assert.equal(parseDraftCallback(123), null) // non-string
})

test('buildDraftCallback rejects an unknown action', () => {
  assert.throws(() => buildDraftCallback('delete', 'x'))
})

test('draftConfirmKeyboard renders Confirm / Edit / Cancel with namespaced data', () => {
  const kb = draftConfirmKeyboard('d1').reply_markup.inline_keyboard
  const all = kb.flat().map((b) => b.callback_data)
  assert.deepEqual(all, ['draft:confirm:d1', 'draft:edit:d1', 'draft:cancel:d1'])
})

// ── Draft lifecycle ───────────────────────────────────────────────────────────

test('createDraftAction stores an awaiting draft with TTL + preview renders', () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const draft = createDraftAction(store, registry, { chatId: 42, intentType: TEST_NOOP_INTENT, payload: { note: 'hi' } })
  assert.equal(draft.status, DRAFT_STATUS.AWAITING)
  assert.equal(draft.chatId, '42')
  assert.ok(draft.expiresAt > draft.createdAt)
  const preview = renderDraftPreview(draft, registry)
  assert.match(preview, /Тестовый черновик/)
  assert.match(preview, /Подтвердите действие/)
})

test('confirm routes to the intent executor (no-op test intent = NO CRM write)', async () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: TEST_NOOP_INTENT, payload: {} })
  const res = await handleDraftConfirm(store, registry, draft.id, {})
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.match(res.message, /не выполнялась/)
  assert.equal(store.get(draft.id).status, DRAFT_STATUS.CONFIRMED)
})

test('confirm executes the registered handler exactly once (write boundary)', async () => {
  const { store } = makeStore()
  const registry = createIntentRegistry()
  let writes = 0
  registry.register('demo_write', {
    renderPreview: () => 'demo',
    execute: async (draft, deps) => { assert.ok(deps && deps.crm, 'deps injected'); writes++; return { message: 'written' } },
  })
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: 'demo_write', payload: {} })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: () => {} })
  assert.equal(writes, 1)
  assert.equal(res.message, 'written')
})

test('cancel marks the draft cancelled and blocks later confirm', async () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: TEST_NOOP_INTENT, payload: {} })
  const c = handleDraftCancel(store, draft.id)
  assert.equal(c.ok, true)
  assert.equal(store.get(draft.id).status, DRAFT_STATUS.CANCELLED)
  const conf = await handleDraftConfirm(store, registry, draft.id, {})
  assert.equal(conf.ok, false)
  assert.equal(conf.status, DRAFT_STATUS.CANCELLED)
})

test('an EXPIRED draft cannot be confirmed (no CRM write after TTL)', async () => {
  const { store, clock } = makeStore(0)
  const registry = createIntentRegistry()
  let writes = 0
  registry.register('demo_write', { renderPreview: () => 'x', execute: async () => { writes++; return {} } })
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: 'demo_write', payload: {} })
  clock.set(31 * 60 * 1000) // past the 30-min TTL
  const res = await handleDraftConfirm(store, registry, draft.id, {})
  assert.equal(res.ok, false)
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0, 'executor never ran for an expired draft')
  assert.match(res.message, /устарел/)
})

test('unknown draft id is handled safely (no throw, no write)', async () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const conf = await handleDraftConfirm(store, registry, 'nope', {})
  assert.equal(conf.ok, false)
  assert.equal(conf.status, 'unknown')
  assert.equal(handleDraftCancel(store, 'nope').ok, false)
  assert.equal(handleDraftEdit(store, 'nope').ok, false)
})

// TELEGRAM-STAGING-DUPLICATE-AI-AND-DRAFT-EXPIRED-DIAGNOSTICS-1 — pin the EXACT
// user-facing message for an unknown/expired draft (the string seen on staging:
// "Черновик не найден или устарел"), so the "draft expired" path stays a safe,
// no-write outcome and is recognizable in diagnostics.
test('unknown draft confirm returns the exact "не найден или устарел" message (no write)', async () => {
  const { store } = makeStore()
  const registry = createIntentRegistry()
  let writes = 0
  registry.register('demo_write', { renderPreview: () => 'x', execute: async () => { writes++; return {} } })
  const conf = await handleDraftConfirm(store, registry, 'ghost-id', { crm: () => { writes++ } })
  assert.equal(conf.ok, false)
  assert.equal(conf.status, 'unknown')
  assert.match(conf.message, /Черновик не найден или устарел/)
  assert.equal(writes, 0, 'no CRM write for an unknown/expired draft')
})

// Simulated CONTAINER RESTART: in-memory drafts live in the draftStore Map, so a
// restart/rebuild clears them. A button tapped on a message from BEFORE the
// restart resolves against a FRESH (empty) store → safe "expired", no write.
// Documents the known in-memory limitation (future: TELEGRAM-DRAFT-PERSISTENCE-1).
test('draft button after a container restart (fresh empty store) expires safely, no write', async () => {
  const registry = createIntentRegistry()
  let writes = 0
  registry.register('demo_write', { renderPreview: () => 'x', execute: async () => { writes++; return {} } })
  // store BEFORE restart — a draft is created and would render a confirm button.
  const before = makeStore().store
  const draft = createDraftAction(before, registry, { chatId: 1, intentType: 'demo_write', payload: {} })
  // ... container restarts → a brand-new, empty store (drafts are in-memory only).
  const after = makeStore().store
  const conf = await handleDraftConfirm(after, registry, draft.id, { crm: () => { writes++ } })
  assert.equal(conf.ok, false)
  assert.equal(conf.status, 'unknown') // not present in the post-restart store
  assert.match(conf.message, /устарел/)
  assert.equal(writes, 0, 'a stale post-restart button must never write')
})

test('confirm of an unsupported intent fails safely (no handler)', async () => {
  const { store } = makeStore()
  const registry = createIntentRegistry() // no intents registered
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: 'create_task', payload: {} })
  const res = await handleDraftConfirm(store, registry, draft.id, {})
  assert.equal(res.ok, false)
  assert.equal(res.status, DRAFT_STATUS.FAILED)
})

test('a throwing executor fails safely (FAILED, no raw error surfaced)', async () => {
  const { store } = makeStore()
  const registry = createIntentRegistry()
  registry.register('boom', { renderPreview: () => 'x', execute: async () => { throw new Error('secret detail') } })
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: 'boom', payload: {} })
  const res = await handleDraftConfirm(store, registry, draft.id, {})
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret detail/.test(res.message), 'raw error never surfaced to the user')
})

test('edit returns the placeholder (real edit UI is a later task)', () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: TEST_NOOP_INTENT, payload: {} })
  assert.equal(handleDraftEdit(store, draft.id).message, EDIT_PLACEHOLDER_TEXT)
})

test('recordDraftEvent hook receives NON-sensitive lifecycle events only', async () => {
  const { store } = makeStore()
  const registry = makeRegistry()
  const events = []
  const deps = { recordDraftEvent: (e) => events.push(e) }
  const draft = createDraftAction(store, registry, { chatId: 1, intentType: TEST_NOOP_INTENT, payload: { note: 'PII?' } })
  await handleDraftConfirm(store, registry, draft.id, deps)
  assert.deepEqual(events, [{ type: 'confirmed', intentType: TEST_NOOP_INTENT }])
  assert.ok(!('payload' in events[0]), 'no payload/PII in the usage event')
})

// ── Registry / taxonomy ───────────────────────────────────────────────────────

test('intent registry validates handlers and lists registered intents', () => {
  const registry = makeRegistry()
  assert.ok(registry.has(TEST_NOOP_INTENT))
  assert.deepEqual(registry.list(), [TEST_NOOP_INTENT])
  assert.throws(() => registry.register('bad', {}), /needs renderPreview/)
  assert.ok(KNOWN_INTENTS.includes('create_task') && KNOWN_INTENTS.includes('parse_lead'))
})
