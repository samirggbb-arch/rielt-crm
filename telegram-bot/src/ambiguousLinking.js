'use strict'

// TELEGRAM-AMBIGUOUS-LINKING-FOUNDATION-1 — reusable ambiguity resolution for
// Telegram Draft Actions. When a Draft Action wants to link an entity (a client
// today; property/deal/lead/etc. later) and the lookup is ambiguous, we attach a
// pending-ambiguity state to the draft and ask the user to choose — NEVER a
// silent wrong link.
//
// PURE module: no network, no provider/AI, no token spend, no ledger. It only
// shapes display text + namespaced callbacks and mutates the in-memory draft
// payload (consistent with the Draft Action foundation). It is entity-AGNOSTIC:
// new entityTypes plug into ENTITY_LINK_FIELDS without rewriting the flow.
//
// Channel note: this lives in the Telegram bot today, but the model (candidates →
// choose → apply, no silent link) is reusable for future messenger/channel
// adapters (Telegram, MAX). A FUTURE AI-powered resolver MUST instead run through
// AI Runtime (source=telegram/messenger) so it appears in Admin AI Finance.

const LINK_CALLBACK_NS = 'link'
const LINK_CALLBACK_ACTIONS = ['select', 'none', 'cancel']

// Telegram callback_data hard limit is 64 bytes. Worst case here:
//   link:select:<draftId 12>:<entityType ~8>:<candidateId ~25> ≈ 60 bytes.
// Candidate ids must stay short (cuid). Over-long candidates are dropped + flagged.
const MAX_CANDIDATES = 6
const MAX_LABEL = 48

// entityType → which draft.payload fields receive the chosen link. Extend here
// to support new entities; the flow itself never changes.
const ENTITY_LINK_FIELDS = {
  client: { idField: 'clientId', nameField: 'clientName', noun: 'клиентов', one: 'клиента' },
  property: { idField: 'propertyId', nameField: 'propertyName', noun: 'объектов', one: 'объект' },
  deal: { idField: 'dealId', nameField: 'dealName', noun: 'сделок', one: 'сделку' },
  lead: { idField: 'leadId', nameField: 'leadName', noun: 'лидов', one: 'лида' },
  task: { idField: 'taskId', nameField: 'taskName', noun: 'задач', one: 'задачу' },
  user: { idField: 'assigneeId', nameField: 'assigneeName', noun: 'сотрудников', one: 'сотрудника' },
}

function entityConfig(entityType) {
  return ENTITY_LINK_FIELDS[entityType] || null
}

/** Build a concise, privacy-safe label for a candidate (entity-specific). */
function candidateLabel(entityType, raw) {
  if (raw && typeof raw.label === 'string' && raw.label.trim()) return raw.label.trim().slice(0, MAX_LABEL)
  if (entityType === 'client') {
    // phone is expected already masked by the backend (phoneMasked).
    const name = (raw && (raw.fullName || raw.name)) || 'Без имени'
    const tg = raw && raw.telegramUsername ? ` @${String(raw.telegramUsername).replace(/^@/, '')}` : ''
    const phone = raw && raw.phoneMasked ? ` · ${raw.phoneMasked}` : ''
    return `${name}${phone}${tg}`.trim().slice(0, MAX_LABEL)
  }
  const generic = (raw && (raw.label || raw.fullName || raw.name || raw.title)) || String((raw && raw.id) || '')
  return String(generic).slice(0, MAX_LABEL)
}

/**
 * Normalize an ambiguity state from a raw candidate list. Caps to MAX_CANDIDATES,
 * drops candidates whose callback would exceed Telegram's limit, and flags
 * truncation so the caller can ask for a more specific query.
 */
function buildAmbiguousLinkingState({ entityType, query, candidates, allowNone = true }) {
  const cfg = entityConfig(entityType)
  if (!cfg) throw new Error(`unknown entityType for ambiguity: ${entityType}`)
  const list = Array.isArray(candidates) ? candidates : []
  const normalized = []
  for (const raw of list) {
    const id = raw && raw.id != null ? String(raw.id) : ''
    if (!id || !/^[A-Za-z0-9_-]{1,40}$/.test(id)) continue // unsafe/long id → skip (callback safety)
    normalized.push({ id, label: candidateLabel(entityType, raw) })
    if (normalized.length >= MAX_CANDIDATES) break
  }
  return {
    entityType,
    query: typeof query === 'string' ? query.slice(0, 80) : '',
    candidates: normalized,
    allowNone: allowNone !== false,
    truncated: list.length > normalized.length,
  }
}

/** Attach the ambiguity state to the draft (mutates the in-memory draft). */
function attachAmbiguity(draft, state) {
  draft.payload = draft.payload || {}
  draft.payload._ambiguity = state
  return draft
}

function hasPendingAmbiguity(draft) {
  const a = draft && draft.payload && draft.payload._ambiguity
  return !!(a && Array.isArray(a.candidates) && a.candidates.length > 0)
}

function clearAmbiguity(draft) {
  if (draft && draft.payload) delete draft.payload._ambiguity
}

/** Choose-prompt text. */
function renderAmbiguousLinkingMessage(state) {
  const cfg = entityConfig(state.entityType)
  const noun = cfg ? cfg.noun : 'записей'
  const byQuery = state.query ? ` по «${state.query}»` : ''
  const lines = [`Нашёл несколько ${noun}${byQuery}. Выберите:`]
  if (state.truncated) lines.push('Показаны первые совпадения — уточните имя или телефон, если нужного нет.')
  return lines.join('\n')
}

// ── Namespaced callbacks ──────────────────────────────────────────────────────

function buildLinkCallback(action, draftId, entityType, candidateId) {
  if (!LINK_CALLBACK_ACTIONS.includes(action)) throw new Error(`bad link action: ${action}`)
  const tail = action === 'select' ? `:${candidateId}` : ''
  const data = `${LINK_CALLBACK_NS}:${action}:${draftId}:${entityType}${tail}`
  if (Buffer.byteLength(data, 'utf8') > 64) throw new Error('link callback_data exceeds 64 bytes')
  return data
}

/** Safe parse of `link:<action>:<draftId>:<entityType>[:<candidateId>]`. Returns null on anything unexpected. */
function parseLinkCallback(data) {
  if (typeof data !== 'string') return null
  const parts = data.split(':')
  if (parts.length < 4) return null
  const [ns, action, draftId, entityType] = parts
  if (ns !== LINK_CALLBACK_NS) return null
  if (!LINK_CALLBACK_ACTIONS.includes(action)) return null
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(draftId)) return null
  if (!/^[a-z_]{1,24}$/.test(entityType)) return null
  if (action === 'select') {
    const candidateId = parts.slice(4).join(':')
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(candidateId)) return null
    return { ns, action, draftId, entityType, candidateId }
  }
  if (parts.length !== 4) return null
  return { ns, action, draftId, entityType, candidateId: null }
}

/** Choose-keyboard for an ambiguity state. Each candidate + optional "Без привязки" + Cancel. */
function buildAmbiguousLinkingKeyboard({ draftId, state }) {
  const rows = []
  for (const c of state.candidates) {
    let cb
    try {
      cb = buildLinkCallback('select', draftId, state.entityType, c.id)
    } catch {
      continue // callback too long for this candidate → skip (documented limit)
    }
    rows.push([{ text: c.label, callback_data: cb }])
  }
  if (state.allowNone) rows.push([{ text: 'Без привязки', callback_data: buildLinkCallback('none', draftId, state.entityType) }])
  rows.push([{ text: '❌ Отмена', callback_data: buildLinkCallback('cancel', draftId, state.entityType) }])
  return { reply_markup: { inline_keyboard: rows } }
}

// ── Selection ─────────────────────────────────────────────────────────────────

/** Validate a selection against the draft's pending ambiguity. */
function validateAmbiguitySelection(draft, selection) {
  if (!hasPendingAmbiguity(draft)) return { ok: false, reason: 'no_pending' }
  const state = draft.payload._ambiguity
  if (!selection || selection.entityType !== state.entityType) return { ok: false, reason: 'entity_mismatch' }
  if (selection.selectedId === 'none') {
    if (!state.allowNone) return { ok: false, reason: 'none_not_allowed' }
    return { ok: true, none: true }
  }
  const candidate = state.candidates.find((c) => c.id === selection.selectedId)
  if (!candidate) return { ok: false, reason: 'unknown_candidate' }
  return { ok: true, candidate }
}

/**
 * Apply a selection: set the entity link fields on the draft payload and clear
 * the ambiguity. On "none" → link fields nulled. On invalid → returns ok:false
 * and leaves the ambiguity intact (so the user can pick again). Mutates draft.
 */
function applyAmbiguousSelection(draft, selection) {
  const v = validateAmbiguitySelection(draft, selection)
  if (!v.ok) return { ok: false, reason: v.reason }
  const cfg = entityConfig(selection.entityType)
  if (v.none) {
    draft.payload[cfg.idField] = null
    draft.payload[cfg.nameField] = null
    clearAmbiguity(draft)
    return { ok: true, none: true }
  }
  draft.payload[cfg.idField] = v.candidate.id
  draft.payload[cfg.nameField] = v.candidate.label
  clearAmbiguity(draft)
  return { ok: true, selectedId: v.candidate.id, selectedLabel: v.candidate.label }
}

module.exports = {
  LINK_CALLBACK_NS,
  LINK_CALLBACK_ACTIONS,
  MAX_CANDIDATES,
  ENTITY_LINK_FIELDS,
  buildAmbiguousLinkingState,
  attachAmbiguity,
  hasPendingAmbiguity,
  clearAmbiguity,
  renderAmbiguousLinkingMessage,
  buildLinkCallback,
  parseLinkCallback,
  buildAmbiguousLinkingKeyboard,
  validateAmbiguitySelection,
  applyAmbiguousSelection,
}
