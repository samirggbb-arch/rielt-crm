'use strict'

// TELEGRAM-DRAFT-PERSISTENCE-1 — async client for the durable Draft Action store.
// The backend (Postgres) is the source of truth, so confirm/cancel survive bot
// restarts. This is a thin wrapper over the injected `crm` helper (bot-secret
// guarded). No secrets here; payload is the intent's draft fields only.
//
// Lifecycle: persist() stores a pending draft BEFORE the confirm button is shown;
// confirm() is an atomic exactly-once claim that the BACKEND executes (dispatch to
// existing services); cancel() transitions pending→cancelled. The in-memory store
// is now only a short-lived write-through cache / ambiguity working copy.

function createDraftClient(crm) {
  if (typeof crm !== 'function') throw new Error('createDraftClient requires a crm function')
  return {
    /** Persist a pending draft (id provided by the bot). Idempotent on the backend. */
    async persist(input) {
      // input: { chatId, draftId, intent, payload, expiresAt, sourceMessageId? }
      return crm('/telegram/bot/drafts', { method: 'POST', body: JSON.stringify(input) })
    },
    /** Atomic exactly-once confirm — backend claims pending→confirmed and executes. */
    async confirm(draftId, chatId) {
      return crm(`/telegram/bot/drafts/${encodeURIComponent(draftId)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ chatId: String(chatId) }),
      })
    },
    /** Cancel a pending draft. */
    async cancel(draftId, chatId) {
      return crm(`/telegram/bot/drafts/${encodeURIComponent(draftId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ chatId: String(chatId) }),
      })
    },
    /** TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — report that the preview/buttons were delivered. */
    async markPreviewSent(draftId, chatId) {
      return crm(`/telegram/bot/drafts/${encodeURIComponent(draftId)}/events`, {
        method: 'POST',
        body: JSON.stringify({ chatId: String(chatId), eventType: 'preview_sent' }),
      })
    },
  }
}

module.exports = { createDraftClient }
