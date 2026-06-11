'use strict'

// TELEGRAM-CREATE-SHOWING-1 — the create_showing Draft Action intent handler.
// Plugs into the generic draftActions registry. The executor performs the CRM
// write ONLY after confirmation, via the injected `crm` dep — REUSING the existing
// bot-secret-guarded /telegram/bot/showings endpoint (deal-centric: it schedules a
// showing on an OWNED deal via the existing service). NOT a provider, NOT a ledger.
//
// The deal is resolved through the ambiguous-linking foundation (entityType
// 'deal' → dealId/dealName), so the choose-flow links it with no silent link.

function renderShowingPreview(payload) {
  const p = payload || {}
  const lines = ['📅 <b>Создать показ?</b>', '']
  lines.push(`Клиент: ${p.dealName || p.clientQuery || 'не указан'}`)
  lines.push(`Объект/адрес: ${p.propertyQuery || 'не указан'}`)
  lines.push(`Дата: ${p.dateText || 'не указана'}`)
  lines.push(`Время: ${p.timeText || 'не указано'}`)
  if (p.comment) lines.push(`Комментарий: ${p.comment}`)
  if (!p.dealId) lines.push('Нужно уточнить, к какой сделке привязать')
  return lines.join('\n')
}

function validateShowingDraft(payload) {
  const missingFields = []
  const p = payload || {}
  if (!p.dealId) missingFields.push('deal')
  if (!p.scheduledAt) missingFields.push('datetime')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the create_showing executor. Writes ONLY via the injected `deps.crm` to
 * the bot showings endpoint, ONLY after confirmation. Throws (→ safe failure)
 * when the deal or the date/time is missing.
 */
function createShowingExecutor() {
  return async (draft, deps) => {
    const p = draft.payload || {}
    if (!p.dealId) throw new Error('deal_unresolved')
    if (!p.scheduledAt) throw new Error('datetime_required')
    if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')
    const created = await deps.crm('/telegram/bot/showings', {
      method: 'POST',
      body: JSON.stringify({
        chatId: draft.chatId,
        dealId: p.dealId,
        scheduledAt: p.scheduledAt,
        notes: p.comment || null,
      }),
    })
    const who = p.dealName || p.clientQuery || 'клиент'
    const when = [p.dateText, p.timeText].filter(Boolean).join(' ')
    return { message: `✅ Показ создан: ${who}${when ? ` · ${when}` : ''}`, showing: created }
  }
}

function buildCreateShowingIntent() {
  return {
    label: 'Создать показ',
    renderPreview: (payload) => renderShowingPreview(payload),
    validate: (payload) => validateShowingDraft(payload),
    requiredPermissions: [],
    execute: createShowingExecutor(),
  }
}

module.exports = {
  buildCreateShowingIntent,
  renderShowingPreview,
  validateShowingDraft,
  createShowingExecutor,
}
