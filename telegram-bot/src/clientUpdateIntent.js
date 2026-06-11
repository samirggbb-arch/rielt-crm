'use strict'

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — the update_client Draft Action intent
// handler. Plugs into the generic draftActions registry. The executor performs
// the CRM write ONLY after confirmation, via the injected `crm` dep — the bot's
// chatId-resolving /telegram/bot/clients/update endpoint (which enforces ownership
// and appends notes server-side). NOT a provider, NOT a ledger, NO schema change.
//
// Client link fields follow the ambiguous-linking convention (client →
// clientId/clientName), so the reusable choose-flow resolves the target.

const STATUS_LABEL = { Hot: 'Горячий', Warm: 'Тёплый', Cold: 'Холодный', Closed: 'Закрыт' }

function formatBudget(value) {
  if (value == null) return null
  if (value >= 1e6) {
    const m = value / 1e6
    return `${Number.isInteger(m) ? m : m.toFixed(1)} млн ₽`
  }
  if (value >= 1e3) return `${Math.round(value / 1e3)} тыс ₽`
  return `${value} ₽`
}

function renderClientUpdatePreview(payload) {
  const p = payload || {}
  const u = p.updates || {}
  const lines = ['✏️ <b>Обновить клиента?</b>', '']
  lines.push(`Клиент: ${p.clientName || p.clientQuery || 'не указан'}`)
  lines.push('Что изменим:')
  if (u.phone) lines.push(`• Телефон: ${u.phone}`)
  if (u.budget != null) lines.push(`• Бюджет: ${formatBudget(u.budget)}`)
  if (u.status) lines.push(`• Статус: ${STATUS_LABEL[u.status] || u.status}`)
  if (u.noteText) lines.push(`• Заметка: ${u.noteText}`)
  if (!u.phone && u.budget == null && !u.status && !u.noteText) lines.push('• (нечего обновлять)')
  if (!p.clientId) lines.push('Нужно уточнить, какого клиента обновить')
  return lines.join('\n')
}

function validateClientUpdateDraft(payload) {
  const missingFields = []
  const p = payload || {}
  const u = p.updates || {}
  if (!p.clientId) missingFields.push('client')
  if (!u.phone && u.budget == null && !u.status && !u.noteText) missingFields.push('update')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the update_client executor. Writes ONLY via the injected `deps.crm` to
 * the bot client-update endpoint, ONLY after confirmation. Sends only the safe
 * structured fields + an optional note. Throws (→ safe failure) when nothing
 * resolvable/updatable.
 */
function createClientUpdateExecutor() {
  return async (draft, deps) => {
    const p = draft.payload || {}
    const u = p.updates || {}
    if (!p.clientId) throw new Error('client_unresolved')
    if (!u.phone && u.budget == null && !u.status && !u.noteText) throw new Error('no_updates')
    if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')
    const updates = {}
    if (u.phone) updates.phone = u.phone
    if (u.budget != null) updates.budget = u.budget
    if (u.status) updates.status = u.status
    if (u.noteText) updates.noteText = u.noteText
    const created = await deps.crm('/telegram/bot/clients/update', {
      method: 'POST',
      body: JSON.stringify({ chatId: draft.chatId, clientId: p.clientId, updates, rawText: p.rawText || null }),
    })
    const name = (created && created.fullName) || p.clientName || 'клиент'
    const parts = []
    if (u.phone) parts.push('телефон')
    if (u.budget != null) parts.push('бюджет')
    if (u.status) parts.push('статус')
    if (u.noteText) parts.push('заметка')
    return { message: `✅ Клиент обновлён: ${name}${parts.length ? ` · ${parts.join(', ')}` : ''}`, client: created }
  }
}

function buildUpdateClientIntent() {
  return {
    label: 'Обновить клиента',
    renderPreview: (payload) => renderClientUpdatePreview(payload),
    validate: (payload) => validateClientUpdateDraft(payload),
    requiredPermissions: [],
    execute: createClientUpdateExecutor(),
  }
}

module.exports = {
  buildUpdateClientIntent,
  renderClientUpdatePreview,
  validateClientUpdateDraft,
  createClientUpdateExecutor,
}
