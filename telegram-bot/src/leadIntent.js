'use strict'

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — the parse_lead Draft Action intent handler.
// Plugs into the generic draftActions registry. The executor performs the CRM
// write ONLY after confirmation, via the injected `crm` dep — reusing the
// existing bot-secret-guarded /telegram/bot/leads endpoint (which resolves
// chatId→userId server-side and creates client+deal through the existing
// services). NOT a provider, NOT a ledger, NO new endpoint, NO schema change.

const { formatBudget } = require('./textToLead')

// AI-LEAD-DEDUPE-1 — a short "new request" title for the follow-up task created when
// the lead matches an existing client (so we attach instead of duplicating).
function buildFollowUpTitle(p) {
  const bits = [`Новая заявка от ${p.clientName || p.fullName || 'клиента'}`]
  const detail = []
  if (p.intentLabel && p.intentLabel !== 'не определено') detail.push(p.intentLabel.toLowerCase())
  const budgetLabel = p.budgetLabel || formatBudget(p.budget)
  if (budgetLabel) detail.push(budgetLabel)
  if (p.area) detail.push(p.area)
  return detail.length ? `${bits[0]}: ${detail.join(', ')}` : bits[0]
}

function renderCreateLeadPreview(payload) {
  const p = payload || {}
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — visible processing label. STRICT: '🧠 ИИ-анализ' only
  // when an AI classify pass actually produced this draft (parserSource==='ai'); deterministic
  // parser output is labelled '⚡ Быстрый разбор'. Unknown source → no processing label.
  const procLabel = p.parserSource === 'ai'
    ? '🧠 <b>ИИ-анализ заявки</b>'
    : p.parserSource === 'deterministic'
      ? '⚡ <b>Быстрый разбор заявки</b>'
      : null
  // AI-LEAD-DEDUPE-1 — existing client matched → confirmation attaches a follow-up,
  // not a duplicate client.
  if (p.clientId) {
    const lines = procLabel ? [procLabel, ''] : []
    lines.push('⚠️ <b>Клиент уже в базе</b>', '')
    lines.push(`Найден: ${p.clientName || p.fullName || '—'}`)
    lines.push('Дубликат НЕ создаю. По заявке создам задачу:')
    lines.push(`Задача: ${buildFollowUpTitle(p)}`)
    return lines.join('\n')
  }
  const lines = [procLabel || '👤 <b>Создать лида?</b>', '']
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
      // AI-LEAD-DEDUPE-1 — existing client matched → DON'T create a duplicate. Attach a
      // confirm-gated follow-up TASK to the existing client (reuses /bot/tasks, which
      // re-validates clientId ownership). Never overwrites client fields.
      if (p.clientId) {
        const title = buildFollowUpTitle(p)
        const task = await deps.crm('/telegram/bot/tasks', {
          method: 'POST',
          body: JSON.stringify({
            chatId: draft.chatId,
            title,
            clientId: p.clientId,
            description: p.rawText ? String(p.rawText).slice(0, 500) : null,
          }),
        })
        return { message: `✅ Клиент уже в базе: ${p.clientName || p.fullName} — дубликат не создан. Создал задачу: «${title}».`, task }
      }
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
