'use strict'

// TELEGRAM-ADD-NOTE-1 — the add_note Draft Action intent handler. Plugs into the
// generic draftActions registry. The executor performs the CRM write ONLY after
// confirmation, via the injected `crm` dep (the bot's chatId-resolving
// /telegram/bot/notes endpoint, which appends to the existing notes field and
// enforces ownership server-side). NOT a provider, NOT a ledger.
//
// Entity link fields follow the ambiguous-linking convention (client →
// clientId/clientName), so the reusable choose-flow resolves the target with no
// silent link. MVP links CLIENT notes; the backend endpoint also supports deal.

const ENTITY_LABEL = { client: 'клиент', property: 'объект', deal: 'сделка' }

function renderAddNotePreview(payload) {
  const p = payload || {}
  const typeLabel = ENTITY_LABEL[p.entityType] || 'не определено'
  const target = p.clientName || p.targetQuery || 'не указано'
  const lines = ['🗒 <b>Добавить заметку?</b>', '']
  lines.push(`Тип: ${typeLabel}`)
  lines.push(`К кому/чему: ${target}`)
  lines.push(`Заметка: ${p.noteText || '—'}`)
  if (!p.clientId) lines.push('Нужно уточнить, к кому привязать')
  return lines.join('\n')
}

function validateAddNoteDraft(payload) {
  const missingFields = []
  const p = payload || {}
  if (!p.noteText || !String(p.noteText).trim()) missingFields.push('noteText')
  if (!p.clientId) missingFields.push('target')
  return { ok: missingFields.length === 0, missingFields }
}

/**
 * Build the add_note executor. Writes ONLY via the injected `deps.crm` to the
 * bot notes endpoint, ONLY after confirmation. Throws (→ safe failure) when the
 * note body or the resolved entity is missing.
 */
function createAddNoteExecutor() {
  return async (draft, deps) => {
    const p = draft.payload || {}
    if (!p.noteText || !String(p.noteText).trim()) throw new Error('noteText_required')
    if (!p.clientId) throw new Error('entity_unresolved')
    if (!deps || typeof deps.crm !== 'function') throw new Error('crm_unavailable')
    const created = await deps.crm('/telegram/bot/notes', {
      method: 'POST',
      body: JSON.stringify({
        chatId: draft.chatId,
        entityType: 'client',
        entityId: p.clientId,
        noteText: p.noteText,
        rawText: p.rawText || null,
      }),
    })
    const name = (created && created.name) || p.clientName || 'клиент'
    return { message: `✅ Заметка добавлена: ${name}`, note: created }
  }
}

function buildAddNoteIntent() {
  return {
    label: 'Добавить заметку',
    renderPreview: (payload) => renderAddNotePreview(payload),
    validate: (payload) => validateAddNoteDraft(payload),
    requiredPermissions: [],
    execute: createAddNoteExecutor(),
  }
}

module.exports = {
  buildAddNoteIntent,
  renderAddNotePreview,
  validateAddNoteDraft,
  createAddNoteExecutor,
}
