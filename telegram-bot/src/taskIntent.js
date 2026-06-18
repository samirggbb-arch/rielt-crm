'use strict'

// TELEGRAM-TEXT-TO-TASK-1 — the create_task Draft Action intent handler.
// Plugs into the generic draftActions registry. The executor performs the CRM
// write ONLY after confirmation, via the injected `crm` dep (the bot's
// chatId-resolving /telegram/bot/tasks endpoint) — NOT a provider, NOT a ledger.

function clientLine(payload) {
  if (payload.clientId && payload.clientName) return `Клиент: ${payload.clientName}`
  return 'Клиент: не привязан'
}

function renderCreateTaskPreview(payload) {
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — visible processing label (strict: '🧠' only for AI).
  const procLabel = payload.parserSource === 'ai'
    ? '🧠 <b>ИИ-анализ задачи</b>'
    : payload.parserSource === 'deterministic'
      ? '⚡ <b>Быстрый разбор задачи</b>'
      : null
  const lines = procLabel
    ? [procLabel, '', `Задача: ${payload.title}`]
    : ['📝 <b>Создать задачу?</b>', '', `Задача: ${payload.title}`]
  if (payload.dateLabel) lines.push(`Дата: ${payload.dateLabel}`)
  lines.push(`Время: ${payload.timeLabel || 'не указано'}`)
  lines.push(clientLine(payload))
  // AI-TASK-LINK-TO-DEAL-CLIENT-1 — show the linked deal when one was resolved.
  if (payload.dealId) lines.push(`Сделка: ${payload.dealLabel || 'привязана'}`)
  if (payload.propertyHint) lines.push(`Объект (контекст): ${payload.propertyHint}`)
  return lines.join('\n')
}

function validateCreateTask(payload) {
  const missingFields = []
  if (!payload || !payload.title || !String(payload.title).trim()) missingFields.push('title')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the create_task intent handler. `execute` writes to the CRM ONLY via the
 * injected `deps.crm` (bot helper) and ONLY after the user confirmed the draft.
 */
function buildCreateTaskIntent() {
  return {
    label: 'Создать задачу',
    renderPreview: (payload) => renderCreateTaskPreview(payload),
    validate: (payload) => validateCreateTask(payload),
    requiredPermissions: [],
    execute: async (draft, deps) => {
      const p = draft.payload || {}
      if (!p.title || !String(p.title).trim()) throw new Error('title_required')
      if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')
      const created = await deps.crm('/telegram/bot/tasks', {
        method: 'POST',
        body: JSON.stringify({
          chatId: draft.chatId,
          title: p.title,
          dueAt: p.dueAt || null,
          clientId: p.clientId || null,
          dealId: p.dealId || null,
          description: p.description || null,
        }),
      })
      const title = (created && created.title) || p.title
      const parts = [`✅ Задача создана: «${title}»`]
      if (p.dateLabel) parts.push(p.timeLabel ? `${p.dateLabel} в ${p.timeLabel}` : p.dateLabel)
      if (p.clientId && p.clientName) parts.push(`клиент ${p.clientName}`)
      if (p.dealId) parts.push('сделка привязана')
      return { message: parts.join(' · '), task: created }
    },
  }
}

module.exports = {
  buildCreateTaskIntent,
  renderCreateTaskPreview,
  validateCreateTask,
}
