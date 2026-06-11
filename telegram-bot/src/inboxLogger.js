'use strict'

// TELEGRAM-INBOX-EVENT-LOG-1 — PURE helper that builds the secret-safe payload for
// an inbound Telegram inbox event (the durable per-user route log). No network, no
// secrets: textPreview is truncated + token-redacted. The bot posts the result
// best-effort to /telegram/bot/inbox-events; the backend re-sanitizes + resolves userId.

const PREVIEW_MAX = 400

// Single-owner pipeline owner → stable handler label.
const OWNER_TO_HANDLER = {
  task: 'text_to_task',
  lead: 'text_to_lead',
  note: 'add_note',
  showing: 'create_showing',
  update_client: 'update_client',
  ai_fallback: 'ai_fallback',
}

function redactPreview(text) {
  return String(text || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .slice(0, PREVIEW_MAX)
}

function eventTypeOf(message) {
  if (!message) return 'unknown'
  if (message.voice) return 'message_voice'
  const t = typeof message.text === 'string' ? message.text : ''
  if (t.startsWith('/')) return 'command'
  if (t) return 'message_text'
  return 'unknown'
}

/**
 * Build an inbox-event payload.
 * @param {object} input
 * @param {object} [input.message]   the inbound Telegram message
 * @param {object} [input.callback]  the inbound callback_query (mutually exclusive with message)
 * @param {string} [input.owner]     single-owner pipeline owner (task/lead/note/showing/update_client/ai_fallback)
 * @param {string} [input.handler]   explicit handler label (overrides owner mapping; e.g. callback_confirm)
 * @param {string} [input.routeResult]
 * @param {string} [input.draftId]
 * @param {string} [input.errorCode]
 * @param {string} [input.errorMessage]
 */
function buildInboxEvent(input = {}) {
  const { message, callback, owner, handler, routeResult, draftId, errorCode, errorMessage } = input
  const src = callback || message || {}
  const chat = src.message ? src.message.chat : src.chat
  const chatId = chat ? String(chat.id) : ''
  const from = src.from || {}
  const handlerLabel = handler || OWNER_TO_HANDLER[owner] || owner || 'ignored'
  const eventType = callback ? 'callback_query' : eventTypeOf(message)
  const previewSource = callback ? callback.data : (message && message.text)
  return {
    chatId,
    telegramUserId: from.id != null ? String(from.id) : null,
    telegramMessageId: callback ? (callback.message && callback.message.message_id != null ? String(callback.message.message_id) : null) : (message && message.message_id != null ? String(message.message_id) : null),
    eventType,
    textPreview: previewSource ? redactPreview(previewSource) : null,
    handler: handlerLabel,
    routeResult: routeResult || null,
    draftId: draftId || null,
    errorCode: errorCode || null,
    errorMessage: errorMessage ? redactPreview(errorMessage).slice(0, 200) : null,
  }
}

module.exports = { buildInboxEvent, OWNER_TO_HANDLER }
