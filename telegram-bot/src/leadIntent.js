'use strict'

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — the parse_lead Draft Action intent handler.
// Plugs into the generic draftActions registry. The executor performs the CRM
// write ONLY after confirmation, via the injected `crm` dep — reusing the
// existing bot-secret-guarded /telegram/bot/leads endpoint (which resolves
// chatId→userId server-side and creates client+deal through the existing
// services). NOT a provider, NOT a ledger, NO new endpoint, NO schema change.

const { formatBudget } = require('./textToLead')

function renderCreateLeadPreview(payload) {
  const p = payload || {}
  const lines = ['👤 <b>Создать лида?</b>', '']
  lines.push(`Клиент: ${p.fullName || '—'}`)
  lines.push(`Телефон: ${p.phone || 'не указан'}`)
  lines.push(`Намерение: ${p.intentLabel || 'не определено'}`)
  const budgetLabel = p.budgetLabel || formatBudget(p.budget)
  if (budgetLabel) lines.push(`Бюджет: ${budgetLabel}`)
  if (p.propertyType) lines.push(`Объект/формат: ${p.propertyType}`)
  if (p.area) lines.push(`Локация: ${p.area}`)
  // TELEGRAM-PARSE-FORWARDED-LEAD-1 — prefer the classified source label
  // ("пересланное сообщение"/"заявка Авито"/…); fall back to a raw-text preview.
  if (p.sourceLabel) lines.push(`Источник: ${p.sourceLabel}`)
  else if (p.rawText) lines.push(`Источник: ${String(p.rawText).slice(0, 160)}`)
  return lines.join('\n')
}

function validateCreateLead(payload) {
  const missingFields = []
  const p = payload || {}
  if (!p.fullName || !String(p.fullName).trim()) missingFields.push('fullName')
  if (!p.phone || !String(p.phone).trim()) missingFields.push('phone')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the parse_lead intent handler. `execute` writes to the CRM ONLY via the
 * injected `deps.crm` (the bot's chatId-resolving /telegram/bot/leads endpoint)
 * and ONLY after the user confirmed the draft.
 */
function buildCreateLeadIntent() {
  return {
    label: 'Создать лида',
    renderPreview: (payload) => renderCreateLeadPreview(payload),
    validate: (payload) => validateCreateLead(payload),
    requiredPermissions: [],
    execute: async (draft, deps) => {
      const p = draft.payload || {}
      // Defense in depth: the existing endpoint requires a name + phone.
      if (!p.fullName || !String(p.fullName).trim()) throw new Error('fullName_required')
      if (!p.phone || !String(p.phone).trim()) throw new Error('phone_required')
      if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')
      const created = await deps.crm('/telegram/bot/leads', {
        method: 'POST',
        body: JSON.stringify({
          chatId: draft.chatId,
          fullName: p.fullName,
          phone: p.phone,
          budget: p.budget != null ? p.budget : null,
          area: p.area || null,
          notes: p.notes || null,
          moveInDate: null,
          residents: null,
          pets: null,
        }),
      })
      const name = (created && created.client && created.client.fullName) || p.fullName
      const parts = [`✅ Лид создан: ${name}`]
      if (p.intentLabel && p.intentLabel !== 'не определено') parts.push(p.intentLabel.toLowerCase())
      const budgetLabel = p.budgetLabel || formatBudget(p.budget)
      if (budgetLabel) parts.push(budgetLabel)
      return { message: parts.join(' · '), lead: created }
    },
  }
}

module.exports = {
  buildCreateLeadIntent,
  renderCreateLeadPreview,
  validateCreateLead,
}
