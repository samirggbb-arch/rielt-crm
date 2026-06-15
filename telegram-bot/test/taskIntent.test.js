'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-TEXT-TO-TASK-1 — create_task intent handler + end-to-end draft
// lifecycle (confirm writes only via the injected crm; cancel/expiry block it).
// No real Telegram/CRM network — crm is a fake.

const { buildCreateTaskIntent, renderCreateTaskPreview, validateCreateTask } = require('../src/taskIntent')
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
  const store = createDraftStore({ now: () => t, ttlMs: 30 * 60 * 1000, genId: (() => { let n = 0; return () => `t${++n}` })() })
  const registry = createIntentRegistry()
  registry.register('create_task', buildCreateTaskIntent())
  return { store, registry, clock: { set: (ms) => { t = ms } } }
}

test('preview shows title, date, time, client + property hint', () => {
  const text = renderCreateTaskPreview({ title: 'позвонить Анне', dateLabel: 'завтра', timeLabel: '12:00', clientId: 'c1', clientName: 'Анна Иванова', propertyHint: 'квартире на Чистопольской' })
  assert.match(text, /Создать задачу/)
  assert.match(text, /позвонить Анне/)
  assert.match(text, /Дата: завтра/)
  assert.match(text, /Время: 12:00/)
  assert.match(text, /Клиент: Анна Иванова/)
  assert.match(text, /Объект \(контекст\): квартире на Чистопольской/)
})

test('preview shows "Клиент: не привязан" and "Время: не указано" when absent', () => {
  const text = renderCreateTaskPreview({ title: 'подготовить документы' })
  assert.match(text, /Клиент: не привязан/)
  assert.match(text, /Время: не указано/)
})

test('validate flags a missing title', () => {
  assert.deepEqual(validateCreateTask({ title: '' }).missingFields, ['title'])
  assert.equal(validateCreateTask({ title: 'ok' }).ok, true)
})

test('confirm creates the task via the injected crm (write only after confirm)', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body) }); return { id: 'task1', title: 'позвонить Анне' } }
  const draft = createDraftAction(store, registry, {
    chatId: '55', intentType: 'create_task',
    payload: { title: 'позвонить Анне', dueAt: '2026-06-10T12:00:00.000Z', dateLabel: 'завтра', timeLabel: '12:00', clientId: 'c1', clientName: 'Анна' },
  })
  // No write before confirm.
  assert.equal(calls.length, 0)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(res.status, DRAFT_STATUS.CONFIRMED)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/telegram/bot/tasks')
  assert.deepEqual(calls[0].body, { chatId: '55', title: 'позвонить Анне', dueAt: '2026-06-10T12:00:00.000Z', clientId: 'c1', dealId: null, description: null })
  assert.match(res.message, /Задача создана/)
})

// AI-TASK-LINK-TO-DEAL-CLIENT-1
test('preview shows the linked deal when payload.dealId is set', () => {
  const text = renderCreateTaskPreview({ title: 'позвонить Тимуру', clientId: 'c1', clientName: 'Тимур', dealId: 'd1', dealLabel: 'Тимур · Чистопольская 20' })
  assert.match(text, /Клиент: Тимур/)
  assert.match(text, /Сделка: Тимур · Чистопольская 20/)
})

test('confirm sends dealId to /telegram/bot/tasks when linked', async () => {
  const { store, registry } = setup()
  const calls = []
  const fakeCrm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body) }); return { id: 'task1', title: 'позвонить Тимуру' } }
  const draft = createDraftAction(store, registry, {
    chatId: '55', intentType: 'create_task',
    payload: { title: 'позвонить Тимуру', dueAt: null, clientId: 'c1', clientName: 'Тимур', dealId: 'd1', dealLabel: 'Тимур · Чистопольская 20' },
  })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm, chatId: '55' })
  assert.equal(res.ok, true)
  assert.equal(calls[0].body.dealId, 'd1')
  assert.equal(calls[0].body.clientId, 'c1')
  assert.match(res.message, /сделка привязана/)
})

test('cancel prevents task creation', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return { id: 'x' } }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_task', payload: { title: 'позвонить' } })
  handleDraftCancel(store, draft.id)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.ok, false)
  assert.equal(writes, 0)
})

test('expired draft prevents task creation (no crm call)', async () => {
  const { store, registry, clock } = setup(0)
  let writes = 0
  const fakeCrm = async () => { writes++; return { id: 'x' } }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_task', payload: { title: 'позвонить' } })
  clock.set(31 * 60 * 1000)
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.EXPIRED)
  assert.equal(writes, 0)
})

test('a backend error during confirm fails safely (no raw error leaked)', async () => {
  const { store, registry } = setup()
  const fakeCrm = async () => { throw new Error('500 secret backend detail') }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_task', payload: { title: 'позвонить' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.ok(!/secret backend detail/.test(res.message))
})

test('executor refuses when title is missing (defense in depth)', async () => {
  const { store, registry } = setup()
  let writes = 0
  const fakeCrm = async () => { writes++; return {} }
  const draft = createDraftAction(store, registry, { chatId: '1', intentType: 'create_task', payload: { title: '' } })
  const res = await handleDraftConfirm(store, registry, draft.id, { crm: fakeCrm })
  assert.equal(res.status, DRAFT_STATUS.FAILED)
  assert.equal(writes, 0)
})
