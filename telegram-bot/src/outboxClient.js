'use strict'

// TELEGRAM-OUTBOX-RETRY-1 — thin async client for the durable outbound outbox
// (backend = source of truth). Bot-secret guarded via the injected `crm` helper.
// No secrets here; payload is the bot's own resend body.

function createOutboxClient(crm) {
  if (typeof crm !== 'function') throw new Error('createOutboxClient requires a crm function')
  const post = (path, body) => crm(path, { method: 'POST', body: JSON.stringify(body) })
  return {
    create(input) {
      // input: { chatId, messageType, textPreview, payload, relatedDraftId?, handler?, idempotencyKey? }
      return post('/telegram/bot/outbox', input)
    },
    markSending(id, chatId) {
      return post(`/telegram/bot/outbox/${encodeURIComponent(id)}/sending`, { chatId: String(chatId) })
    },
    markSent(id, chatId, telegramMessageId) {
      return post(`/telegram/bot/outbox/${encodeURIComponent(id)}/sent`, { chatId: String(chatId), telegramMessageId: telegramMessageId != null ? String(telegramMessageId) : null })
    },
    scheduleRetry(id, chatId, opts = {}) {
      return post(`/telegram/bot/outbox/${encodeURIComponent(id)}/retry`, { chatId: String(chatId), errorCode: opts.errorCode ?? null, errorMessage: opts.errorMessage ?? null })
    },
    markFailed(id, chatId, opts = {}) {
      return post(`/telegram/bot/outbox/${encodeURIComponent(id)}/failed`, { chatId: String(chatId), errorCode: opts.errorCode ?? null, errorMessage: opts.errorMessage ?? null })
    },
    async fetchDue(limit = 20) {
      const res = await crm(`/telegram/bot/outbox/due?limit=${encodeURIComponent(String(limit))}`)
      return Array.isArray(res && res.items) ? res.items : []
    },
  }
}

module.exports = { createOutboxClient }
