'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — parse_lead intent handler + end-to-end draft
// lifecycle (confirm writes ONLY via the injected crm to the existing
// /telegram/bot/leads endpoint; cancel/expiry block it). No real Telegram/CRM
// network — crm is a fake. No provider/LLM/ledger.

const { buildCreateLeadIntent, renderCreateLeadPreview, validateCreateLead } = require('../src/leadIntent')
const {
  createDraftStore,
  createIntentRegistry,
  createDraftAction,
  handleDraftConfirm,
  handleDraftCancel,
  DRAFT_STATUS,
} = require('../src/draftActions')

function setup(startMs = 1_000_000) {
  let t = startMs
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: (() => { let n = 0; return () => `l${++n}` })() })
  const registry = createIntentRegistry()
  registry.register('parse_lead', buildCreateLeadIntent())
  return { store, registry, clock: { set: (ms) => { t = ms } } }
}

const FULL_PAYLOAD = {
  fullName: 'Анна', phone: '+79001234567', intent: 'rent', intentLabel: 'Аренда',
  budget: 70000, budgetLabel: '70 тыс ₽', propertyType: '2-комн', rooms: 2, area: 'район центр', notes: 'исходный текст',
}

test('preview shows client, phone, intent, budget, format, area', () => {
  const text = renderCreateLeadPreview({ ...FULL_PAYLOAD, rawText: 'Анна, ищет 2к до 70к' })
  assert.match(text, /Создать лида/)
  assert.match(text, /Клиент: Анна/)
  assert.match(text, /Телефон: \+79001234567/)
  assert.match(text, /Намерение: Аренда/)
  assert.match(text, /Бюджет: 70 тыс ₽/)
  assert.match(text, /Объект\/формат: 2-комн/)
  assert.match(text, /Локация: район центр/)
})

test('preview shows fallbacks when fields absent', () => {
  const text = renderCreateLeadPreview({ fullName: null, phone: null })
  assert.match(text, /Клиент: —/)
  assert.match(text, /Телефон: не указан/)
  assert.match(text, /Намерение: не определено/)
})

test('validate flags missing fullName + phone', () => {
  assert.deepEqual(validateCreateLead({}).missingFields, ['fullName', 'phone'])
  assert.equal(validateCreateLead({ fullName: 'Анна', phone: '+79001234567' }).ok, true)
})

test('confirm creates the lead via injected crm → /telegram/bot/leads (write only after confirm)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body), method: opts.method }); return { client: { fullName: 'Анна' }, deal: { id: 'd1' } } }
  const draft = createDraftAction(store, registry, { chatId: '55', intentType: 'parse_lead', payload: FULL_PAYLOAD })
  assert.equal(calls.length, 0) // no write before confirm
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.equal(calls.length, 1) // EXACTLY one CRM write
  assert.equal(calls[0].path, '/telegram/bot/leads')
  assert.equal(calls[0].method, 'POST')
  assert.equal(calls[0].body.chatId, '55')
  assert.equal(calls[0].body.fullName, 'Анна')
  assert.equal(calls[0].body.phone, '+79001234567')
  assert.equal(calls[0].body.budget, 70000)
  assert.match(res.message, /Лид создан/)
})

// AI-LEAD-DEDUPE-1 — existing client matched → attach a follow-up, never duplicate.
test('preview: existing client matched (clientId) → dedupe notice, no "Создать лида"', () => {
  const text = renderCreateLeadPreview({ ...FULL_PAYLOAD, clientId: 'c1', clientName: 'Анна Иванова' })
  assert.match(text, /Клиент уже в базе/)
  assert.match(text, /Найден: Анна Иванова/)
  assert.match(text, /Новая заявка от Анна Иванова/)
  assert.doesNotMatch(text, /Создать лида\?/)
})

test('confirm with existing clientId → posts /bot/tasks (follow-up), NOT /bot/leads (no duplicate)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body), method: opts.method }); return { id: 't1', title: 'Новая заявка' } }
  const draft = createDraftAction(store, registry, { chatId: '55', intentType: 'parse_lead', payload: { ...FULL_PAYLOAD, clientId: 'c1', clientName: 'Анна Иванова', rawText: 'Анна хочет 2к до 70к' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/telegram/bot/tasks') // follow-up task, not a new lead
  assert.equal(calls[0].body.clientId, 'c1')
  assert.ok(!calls.some((c) => c.path === '/telegram/bot/leads'), 'must NOT create a duplicate lead/client')
  assert.match(res.message, /дубликат не создан/)
})

test('cancel prevents lead creation', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return { client: {}, deal: {} } }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'parse_lead', payload: FULL_PAYLOAD })
  handleDraftCancel(store, draft.id)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, false)
  assert.equal(writes, 0)
})

test('expired draft prevents lead creation (no crm call)', async () => {
  const { store, registry, clock } = setup(0)
  let writes = 0
  const fakeCrm = async () => { writes++; return { client: {}, deal: {} } }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'parse_lead', payload: FULL_PAYLOAD })
  clock.set(31 * 60 * 1000)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0)
})

test('a backend error during confirm fails safely (no raw error leaked)', async () => {
  const { store, registry } = setup()
  const fakeCrm = async () => { throw new Error('500 secret backend detail') }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'parse_lead', payload: FULL_PAYLOAD })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret backend detail/.test(res.message))
})

test('executor refuses when phone is missing (defense in depth, no write)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return { client: {}, deal: {} } }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'parse_lead', payload: { fullName: 'Анна', phone: '' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})

test('intent module references no provider/ledger/gateway', () => {
  const fs = require('node:fs')
  const path = require('node:path')
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'leadIntent.js'), 'utf8')
  for (const banned of ['anthropic', 'openai', 'claude', 'requestClaude', 'spendAiCredits', 'aiUsageLedger', 'gateway', 'fetch(']) {
    assert.ok(!new RegExp(banned.replace(/[()]/g, '\\$&'), 'i').test(src), `leadIntent must not reference ${banned}`)
  }
})
