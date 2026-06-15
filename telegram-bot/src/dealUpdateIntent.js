'use strict'

// AI-DEAL-UPDATE-FLOW-1 — the deal_update Draft Action intent handler. Plugs into
// the generic draftActions registry. The executor performs the CRM write ONLY after
// confirmation, via the injected `crm` dep — the bot's chatId-resolving
// /telegram/bot/deals/update endpoint (which enforces ownership server-side and only
// touches the safe whitelist: budget / appended note / rent reject). NOT a provider,
// NOT a ledger, NO schema change.
//
// Deal link fields follow the ambiguous-linking convention (deal → dealId/dealLabel),
// so the reusable choose-flow resolves the target when several active deals match.

function formatBudget(value) {
  if (value == null) return null
  if (value >= 1e6) {
    const m = value / 1e6
    return `${Number.isInteger(m) ? m : m.toFixed(1)} млн ₽`
  }
  if (value >= 1e3) return `${Math.round(value / 1e3)} тыс ₽`
  return `${value} ₽`
}

function renderDealUpdatePreview(payload) {
  const p = payload || {}
  const o = p.operations || {}
  const lines = ['🤝 <b>Обновить сделку?</b>', '']
  lines.push(`Клиент: ${p.clientName || p.clientQuery || 'не указан'}`)
  lines.push(`Сделка: ${p.dealLabel || p.dealName || (p.dealId ? p.dealId : 'не выбрана')}`)
  lines.push('Что изменим:')
  if (o.refuse) {
    lines.push('• Статус: ❌ Отказ (сделка закрывается)')
  } else {
    if (o.budget != null) lines.push(`• Бюджет: ${formatBudget(o.budget)}`)
    if (o.noteAppend) lines.push(`• Заметка к сделке: ${o.noteAppend}`)
    if (o.budget == null && !o.noteAppend) lines.push('• (нечего обновлять)')
  }
  if (!p.dealId) lines.push('Нужно уточнить, какую сделку обновить')
  return lines.join('\n')
}

function hasAnyOperation(o) {
  return !!(o && (o.refuse || o.budget != null || o.noteAppend))
}

function validateDealUpdateDraft(payload) {
  const missingFields = []
  const p = payload || {}
  if (!p.dealId) missingFields.push('deal')
  if (!hasAnyOperation(p.operations)) missingFields.push('update')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the deal_update executor. Writes ONLY via the injected `deps.crm` to the bot
 * deal-update endpoint, ONLY after confirmation. Sends only the safe whitelist
 * (budget / noteAppend / refuse). Throws (→ safe failure) when nothing resolvable/updatable.
 */
function createDealUpdateExecutor() {
  return async (draft, deps) => {
    const p = draft.payload || {}
    const o = p.operations || {}
    if (!p.dealId) throw new Error('deal_unresolved')
    if (!hasAnyOperation(o)) throw new Error('no_updates')
    if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')

    const body = { chatId: draft.chatId, dealId: p.dealId }
    if (o.refuse) {
      body.refuse = true
      if (o.reason) body.reason = o.reason
    } else {
      if (o.budget != null) body.budget = o.budget
      if (o.noteAppend) body.noteAppend = o.noteAppend
    }
    const updated = await deps.crm('/telegram/bot/deals/update', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    const name = p.dealLabel || p.dealName || p.clientName || (updated && updated.title) || 'сделка'
    let what
    if (o.refuse) what = 'отказ'
    else {
      const parts = []
      if (o.budget != null) parts.push('бюджет')
      if (o.noteAppend) parts.push('заметка')
      what = parts.join(', ')
    }
    return { message: `✅ Сделка обновлена: ${name}${what ? ` · ${what}` : ''}`, deal: updated }
  }
}

function buildDealUpdateIntent() {
  return {
    label: 'Обновить сделку',
    renderPreview: (payload) => renderDealUpdatePreview(payload),
    validate: (payload) => validateDealUpdateDraft(payload),
    requiredPermissions: [],
    execute: createDealUpdateExecutor(),
  }
}

module.exports = {
  buildDealUpdateIntent,
  renderDealUpdatePreview,
  validateDealUpdateDraft,
  createDealUpdateExecutor,
}
