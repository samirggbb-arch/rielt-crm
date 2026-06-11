'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-INBOX-EVENT-LOG-1 — pure inbox-event builder: handler mapping, route
// result, eventType, truncation, redaction. No network/secrets.

const { buildInboxEvent } = require('../src/inboxLogger')

const msg = (text, extra = {}) => ({ chat: { id: 55 }, from: { id: 7 }, message_id: 42, text, ...extra })

test('lead → handler=text_to_lead, routeResult=draft_created, draftId', () => {
  const e = buildInboxEvent({ message: msg('Анна, +79001112233'), owner: 'lead', routeResult: 'draft_created', draftId: 'd1' })
  assert.equal(e.handler, 'text_to_lead')
  assert.equal(e.routeResult, 'draft_created')
  assert.equal(e.draftId, 'd1')
  assert.equal(e.chatId, '55')
  assert.equal(e.telegramUserId, '7')
  assert.equal(e.telegramMessageId, '42')
  assert.equal(e.eventType, 'message_text')
})

test('owner→handler mapping for all deterministic handlers + ai_fallback', () => {
  assert.equal(buildInboxEvent({ message: msg('x'), owner: 'task' }).handler, 'text_to_task')
  assert.equal(buildInboxEvent({ message: msg('x'), owner: 'note' }).handler, 'add_note')
  assert.equal(buildInboxEvent({ message: msg('x'), owner: 'showing' }).handler, 'create_showing')
  assert.equal(buildInboxEvent({ message: msg('x'), owner: 'update_client' }).handler, 'update_client')
  assert.equal(buildInboxEvent({ message: msg('x'), owner: 'ai_fallback', routeResult: 'ai_fallback_used' }).handler, 'ai_fallback')
})

test('eventType: command / message_text / voice / unknown', () => {
  assert.equal(buildInboxEvent({ message: msg('/today') }).eventType, 'command')
  assert.equal(buildInboxEvent({ message: msg('привет') }).eventType, 'message_text')
  assert.equal(buildInboxEvent({ message: msg('', { voice: { file_id: 'x' } }) }).eventType, 'message_voice')
  assert.equal(buildInboxEvent({ message: msg('') }).eventType, 'unknown')
})

test('explicit handler (ignored) overrides owner mapping', () => {
  assert.equal(buildInboxEvent({ message: msg('hmm'), handler: 'ignored', routeResult: 'ignored' }).handler, 'ignored')
})

test('callback event: eventType=callback_query, preview from callback.data', () => {
  const e = buildInboxEvent({ callback: { id: 'c', data: 'draft:confirm:d9', from: { id: 7 }, message: { chat: { id: 55 }, message_id: 42 } }, handler: 'callback_confirm', routeResult: 'crm_write_requested', draftId: 'd9' })
  assert.equal(e.eventType, 'callback_query')
  assert.equal(e.handler, 'callback_confirm')
  assert.equal(e.chatId, '55')
  assert.match(e.textPreview, /draft:confirm:d9/)
})

test('textPreview is truncated to 400 chars', () => {
  const e = buildInboxEvent({ message: msg('a'.repeat(900)), owner: 'ai_fallback' })
  assert.ok(e.textPreview.length <= 400)
})

test('textPreview redacts token-like substrings (no secret leak)', () => {
  const e = buildInboxEvent({ message: msg('тут токен bot123456789:AAH-SuperSecretTokenValue1234567890 в тексте'), owner: 'ai_fallback' })
  assert.ok(!/AAH-SuperSecretTokenValue1234567890/.test(e.textPreview), 'token redacted')
})

test('no chatId when message has no chat (caller skips the post)', () => {
  const e = buildInboxEvent({ message: { from: { id: 1 }, text: 'x' }, owner: 'task' })
  assert.equal(e.chatId, '')
})
