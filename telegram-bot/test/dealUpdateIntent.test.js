'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// AI-DEAL-UPDATE-FLOW-1 — deal_update intent: preview / validate / confirm-gated executor.
const {
  buildDealUpdateIntent,
  renderDealUpdatePreview,
  validateDealUpdateDraft,
  createDealUpdateExecutor,
} = require('../src/dealUpdateIntent')

test('preview shows client, deal and structured changes', () => {
  const out = renderDealUpdatePreview({
    clientName: 'Тимур Закиров',
    dealLabel: 'Тимур Закиров · Чистопольская 5',
    operations: { budget: 90000, noteAppend: 'хочет только Чистопольскую' },
  })
  assert.ok(/Тимур Закиров/.test(out))
  assert.ok(/Чистопольская 5/.test(out))
  assert.ok(/Бюджет/.test(out) && /90 тыс|90000/.test(out.replace(/ /g, ' ')))
  assert.ok(/Заметка/.test(out))
})

test('preview shows refusal clearly', () => {
  const out = renderDealUpdatePreview({ clientName: 'Тимур', dealLabel: 'Тимур · аренда', operations: { refuse: true } })
  assert.ok(/Отказ/.test(out))
})

test('validate: needs a resolved deal and at least one operation', () => {
  assert.equal(validateDealUpdateDraft({ dealId: 'd1', operations: { budget: 90000 } }).ok, true)
  assert.equal(validateDealUpdateDraft({ operations: { budget: 90000 } }).ok, false) // no deal
  assert.equal(validateDealUpdateDraft({ dealId: 'd1', operations: {} }).ok, false) // no update
})

test('executor posts ONLY via crm to /bot/deals/update with the safe whitelist (budget+note)', async () => {
  const calls = []
  const crm = async (path, opts) => { calls.push({ path, body: JSON.parse(opts.body) }); return { title: 'Сделка' } }
  const exec = createDealUpdateExecutor()
  const res = await exec(
    { chatId: '42', payload: { dealId: 'd1', dealLabel: 'Тимур · аренда', operations: { budget: 90000, noteAppend: 'только Чистопольская' } } },
    { crm },
  )
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/telegram/bot/deals/update')
  assert.deepEqual(calls[0].body, { chatId: '42', dealId: 'd1', budget: 90000, noteAppend: 'только Чистопольская' })
  assert.ok(/Сделка обновлена/.test(res.message))
})

test('executor sends refuse (not budget) for a refusal op', async () => {
  const calls = []
  const crm = async (path, opts) => { calls.push(JSON.parse(opts.body)); return { title: 'Сделка' } }
  const exec = createDealUpdateExecutor()
  await exec({ chatId: '42', payload: { dealId: 'd1', operations: { refuse: true, reason: 'клиент отказался' } } }, { crm })
  assert.deepEqual(calls[0], { chatId: '42', dealId: 'd1', refuse: true, reason: 'клиент отказался' })
})

test('executor refuses to write without a resolved deal or without operations', async () => {
  const exec = createDealUpdateExecutor()
  await assert.rejects(exec({ chatId: '1', payload: { operations: { budget: 1 } } }, { crm: async () => ({}) }), /deal_unresolved/)
  await assert.rejects(exec({ chatId: '1', payload: { dealId: 'd1', operations: {} } }, { crm: async () => ({}) }), /no_updates/)
})

test('buildDealUpdateIntent wires the registry shape', () => {
  const intent = buildDealUpdateIntent()
  assert.equal(typeof intent.execute, 'function')
  assert.equal(typeof intent.renderPreview, 'function')
  assert.equal(typeof intent.validate, 'function')
})
