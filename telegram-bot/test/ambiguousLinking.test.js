'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — reusable ambiguity resolution.
// Pure unit tests: no network, no provider, no ledger.

const {
  buildAmbiguousLinkingState,
  attachAmbiguity,
  hasPendingAmbiguity,
  clearAmbiguity,
  renderAmbiguousLinkingMessage,
  buildLinkCallback,
  parseLinkCallback,
  buildAmbiguousLinkingKeyboard,
  validateAmbiguitySelection,
  applyAmbiguousSelection,
  MAX_CANDIDATES,
} = require('../src/ambiguousLinking')

const CLIENTS = [
  { id: 'c1', fullName: 'Анна Иванова', phoneMasked: '+7•••••1234' },
  { id: 'c2', fullName: 'Анна Петрова', phoneMasked: '+7•••••5678' },
]

function draftWith(state) {
  const d = { id: 'd1', status: 'awaiting_confirmation', payload: {} }
  if (state) attachAmbiguity(d, state)
  return d
}

// ── State + render ─────────────────────────────────────────────────────────────

test('buildAmbiguousLinkingState normalizes candidates, masks phone in labels', () => {
  const s = buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS })
  assert.equal(s.entityType, 'client')
  assert.equal(s.candidates.length, 2)
  assert.match(s.candidates[0].label, /Анна Иванова · \+7•••••1234/)
  assert.equal(s.allowNone, true)
  assert.equal(s.truncated, false)
})

test('state caps to MAX_CANDIDATES and flags truncation', () => {
  const many = Array.from({ length: MAX_CANDIDATES + 3 }, (_, i) => ({ id: `c${i}`, fullName: `Имя${i}` }))
  const s = buildAmbiguousLinkingState({ entityType: 'client', query: 'Имя', candidates: many })
  assert.equal(s.candidates.length, MAX_CANDIDATES)
  assert.equal(s.truncated, true)
  assert.match(renderAmbiguousLinkingMessage(s), /уточните/)
})

test('unknown entityType throws (must be registered)', () => {
  assert.throws(() => buildAmbiguousLinkingState({ entityType: 'unicorn', candidates: [] }))
})

test('render message names the entity + query', () => {
  const s = buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS })
  assert.match(renderAmbiguousLinkingMessage(s), /несколько клиентов по «Анна»/)
})

// ── Callbacks ──────────────────────────────────────────────────────────────────

test('callbacks are namespaced, length-safe, and round-trip', () => {
  const cb = buildLinkCallback('select', 'd1', 'client', 'c2')
  assert.equal(cb, 'link:select:d1:client:c2')
  assert.ok(Buffer.byteLength(cb, 'utf8') <= 64)
  assert.deepEqual(parseLinkCallback(cb), { ns: 'link', action: 'select', draftId: 'd1', entityType: 'client', candidateId: 'c2' })
  assert.deepEqual(parseLinkCallback('link:none:d1:client'), { ns: 'link', action: 'none', draftId: 'd1', entityType: 'client', candidateId: null })
  assert.deepEqual(parseLinkCallback('link:cancel:d1:client'), { ns: 'link', action: 'cancel', draftId: 'd1', entityType: 'client', candidateId: null })
})

test('parseLinkCallback rejects foreign / malformed callbacks', () => {
  assert.equal(parseLinkCallback('task:client:d1:c2'), null) // old namespace
  assert.equal(parseLinkCallback('link:explode:d1:client'), null) // bad action
  assert.equal(parseLinkCallback('link:select:d1:client'), null) // select needs candidateId
  assert.equal(parseLinkCallback('link:none:d1:client:extra'), null) // none takes no candidate
  assert.equal(parseLinkCallback('link:select:d1:Client:c2'), null) // entityType must be lowercase
  assert.equal(parseLinkCallback(42), null)
})

test('keyboard renders one row per candidate + "Без привязки" + Отмена', () => {
  const s = buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS })
  const kb = buildAmbiguousLinkingKeyboard({ draftId: 'd1', state: s }).reply_markup.inline_keyboard
  const datas = kb.flat().map((b) => b.callback_data)
  assert.deepEqual(datas, ['link:select:d1:client:c1', 'link:select:d1:client:c2', 'link:none:d1:client', 'link:cancel:d1:client'])
})

// ── Selection ──────────────────────────────────────────────────────────────────

test('hasPendingAmbiguity true only while candidates remain', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS }))
  assert.equal(hasPendingAmbiguity(d), true)
  clearAmbiguity(d)
  assert.equal(hasPendingAmbiguity(d), false)
})

test('selecting a candidate sets clientId/clientName and clears ambiguity', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS }))
  const res = applyAmbiguousSelection(d, { entityType: 'client', selectedId: 'c2' })
  assert.equal(res.ok, true)
  assert.equal(d.payload.clientId, 'c2')
  assert.match(d.payload.clientName, /Анна Петрова/)
  assert.equal(hasPendingAmbiguity(d), false)
})

test('selecting "none" nulls the link and clears ambiguity', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS }))
  const res = applyAmbiguousSelection(d, { entityType: 'client', selectedId: 'none' })
  assert.equal(res.ok, true)
  assert.equal(res.none, true)
  assert.equal(d.payload.clientId, null)
  assert.equal(hasPendingAmbiguity(d), false)
})

test('invalid candidate id does NOT mutate the draft and keeps ambiguity', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS }))
  const res = applyAmbiguousSelection(d, { entityType: 'client', selectedId: 'cZZZ' })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'unknown_candidate')
  assert.equal(d.payload.clientId, undefined) // not set
  assert.equal(hasPendingAmbiguity(d), true) // still pending → user can pick again
})

test('entityType mismatch is rejected', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'client', query: 'Анна', candidates: CLIENTS }))
  const v = validateAmbiguitySelection(d, { entityType: 'property', selectedId: 'c1' })
  assert.equal(v.ok, false)
  assert.equal(v.reason, 'entity_mismatch')
})

test('selection on a draft with no pending ambiguity is a no-op failure', () => {
  const d = draftWith(null)
  const res = applyAmbiguousSelection(d, { entityType: 'client', selectedId: 'c1' })
  assert.equal(res.ok, false)
  assert.equal(res.reason, 'no_pending')
})

test('future entityType (property) reuses the same flow', () => {
  const d = draftWith(buildAmbiguousLinkingState({ entityType: 'property', query: 'Чистопольская', candidates: [{ id: 'p1', name: 'Чистопольская 7' }, { id: 'p2', name: 'Чистопольская 9' }] }))
  const res = applyAmbiguousSelection(d, { entityType: 'property', selectedId: 'p1' })
  assert.equal(res.ok, true)
  assert.equal(d.payload.propertyId, 'p1')
  assert.match(d.payload.propertyName, /Чистопольская 7/)
})
