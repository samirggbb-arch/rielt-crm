'use strict'

// TELEGRAM-DRAFT-ACTION-FLOW-1 — reusable "Draft Action" foundation for the
// future Telegram AI Operator. Implements the safety base:
//   Telegram input → interpreted action DRAFT → user CONFIRMATION → CRM write.
//
// This module is PURE infrastructure: no network, no Telegram/CRM/provider call,
// no env, no side effects at import. It is fully unit-testable. bot.js wires it
// in (a dev-gated /draft_test_task command + a `draft:` callback branch) and
// injects real { tg, crm } deps only into the confirm executor — so a CRM write
// can only happen AFTER an explicit confirmation, through existing services.
//
// Architecture notes (kept clean + extensible for later intents):
//   - Intents plug in via a registry (intentType → renderPreview/validate/execute/
//     requiredPermissions), so adding create_task/add_note/parse_lead/etc. later
//     is registration, not if/else spaghetti.
//   - Drafts live in an in-memory store with a TTL (matches the bot's existing
//     in-memory Map session model). A persistent DraftAction model is a documented
//     follow-up (would be additive + owner-approved) — NOT needed for this MVP.
//   - Callback data is namespaced + length-safe: `draft:<action>:<draftId>`.
//   - No raw provider output / prompts / secrets are ever produced here.

const crypto = require('crypto')

// 30 minutes — a stale confirm tap must not silently write a CRM record.
const DRAFT_TTL_MS = 30 * 60 * 1000

const DRAFT_CALLBACK_NS = 'draft'
// TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — 'enrich' = "🧠 Улучшить ИИ" on fast-parsed drafts.
const DRAFT_CALLBACK_ACTIONS = ['confirm', 'edit', 'cancel', 'enrich']

const DRAFT_STATUS = {
  CREATED: 'draft_created',
  AWAITING: 'awaiting_confirmation',
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
  EXPIRED: 'expired',
  FAILED: 'failed',
}

// Planned intent taxonomy (handlers are added in later Telegram waves). Listed
// for reference + so the registry/tests can assert known types. Only `test_noop`
// has a handler in this foundational task.
const TEST_NOOP_INTENT = 'test_noop'
const KNOWN_INTENTS = [
  'create_task',
  'add_note',
  'parse_lead',
  'create_showing',
  'create_property',
  'update_client',
  'update_property',
  'generate_property_description',
  'match_objects_for_client',
  'match_clients_for_property',
  TEST_NOOP_INTENT,
]

const EDIT_PLACEHOLDER_TEXT =
  'Редактирование черновика будет добавлено следующим шагом. Отмените и отправьте уточнённое сообщение.'

// ── Callback data helpers (namespaced + length/charset safe) ──────────────────

function buildDraftCallback(action, draftId) {
  if (!DRAFT_CALLBACK_ACTIONS.includes(action)) throw new Error(`bad draft action: ${action}`)
  const data = `${DRAFT_CALLBACK_NS}:${action}:${draftId}`
  // Telegram callback_data hard limit is 64 bytes.
  if (Buffer.byteLength(data, 'utf8') > 64) throw new Error('draft callback_data exceeds 64 bytes')
  return data
}

/** Safely parse `draft:<action>:<draftId>`. Returns null for anything unexpected. */
function parseDraftCallback(data) {
  if (typeof data !== 'string') return null
  const parts = data.split(':')
  if (parts.length !== 3) return null
  const [ns, action, draftId] = parts
  if (ns !== DRAFT_CALLBACK_NS) return null
  if (!DRAFT_CALLBACK_ACTIONS.includes(action)) return null
  if (!draftId || !/^[A-Za-z0-9_-]{1,48}$/.test(draftId)) return null
  return { ns, action, draftId }
}

/** Reusable Confirm / Edit / Cancel inline keyboard for a draft.
 * TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — opts.showEnrich adds "🧠 Улучшить ИИ" on fast-parsed
 * (deterministic) drafts so the user can ask for an AI pass; AI-produced drafts omit it. */
function draftConfirmKeyboard(draftId, opts = {}) {
  const rows = [[{ text: '✅ Создать', callback_data: buildDraftCallback('confirm', draftId) }]]
  if (opts.showEnrich) {
    rows.push([{ text: '🧠 Улучшить ИИ', callback_data: buildDraftCallback('enrich', draftId) }])
  }
  rows.push([
    { text: '✏️ Изменить', callback_data: buildDraftCallback('edit', draftId) },
    { text: '❌ Отмена', callback_data: buildDraftCallback('cancel', draftId) },
  ])
  return { reply_markup: { inline_keyboard: rows } }
}

// ── Intent registry ───────────────────────────────────────────────────────────

function createIntentRegistry() {
  const map = new Map()
  return {
    register(intentType, handler) {
      if (!intentType || typeof intentType !== 'string') throw new Error('intentType is required')
      if (!handler || typeof handler.renderPreview !== 'function' || typeof handler.execute !== 'function') {
        throw new Error(`intent "${intentType}" needs renderPreview() + execute()`)
      }
      map.set(intentType, {
        label: handler.label || intentType,
        renderPreview: handler.renderPreview,
        validate: typeof handler.validate === 'function' ? handler.validate : () => ({ ok: true, missingFields: [] }),
        execute: handler.execute,
        requiredPermissions: Array.isArray(handler.requiredPermissions) ? handler.requiredPermissions : [],
      })
      return this
    },
    get: (intentType) => map.get(intentType) || null,
    has: (intentType) => map.has(intentType),
    list: () => Array.from(map.keys()),
  }
}

// ── Draft store (in-memory, TTL) ──────────────────────────────────────────────

function defaultGenId() {
  return crypto.randomBytes(6).toString('hex') // 12 hex chars — short, callback-safe
}

function createDraftStore(opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now()
  const ttlMs = typeof opts.ttlMs === 'number' && opts.ttlMs > 0 ? opts.ttlMs : DRAFT_TTL_MS
  const genId = typeof opts.genId === 'function' ? opts.genId : defaultGenId
  const drafts = new Map()

  function createDraft(input) {
    const id = genId()
    const createdAt = now()
    const draft = {
      id,
      chatId: String(input.chatId),
      userId: input.userId != null ? String(input.userId) : null,
      intentType: input.intentType,
      status: DRAFT_STATUS.AWAITING,
      payload: input.payload || {},
      preview: typeof input.preview === 'string' ? input.preview : '',
      sourceMessageId: input.sourceMessageId != null ? input.sourceMessageId : null,
      confidence: typeof input.confidence === 'number' ? input.confidence : null,
      warnings: Array.isArray(input.warnings) ? input.warnings.slice(0, 10) : [],
      missingFields: Array.isArray(input.missingFields) ? input.missingFields.slice(0, 20) : [],
      createdAt,
      expiresAt: createdAt + ttlMs,
    }
    drafts.set(id, draft)
    return draft
  }

  function get(id) {
    return drafts.get(id) || null
  }
  function isExpired(draft, at = now()) {
    return !!draft && at >= draft.expiresAt
  }
  function setStatus(id, status) {
    const d = drafts.get(id)
    if (d) d.status = status
    return d || null
  }
  /** Mark stale awaiting drafts EXPIRED. Returns the count swept. */
  function sweepExpired(at = now()) {
    let n = 0
    for (const d of drafts.values()) {
      if (d.status === DRAFT_STATUS.AWAITING && at >= d.expiresAt) {
        d.status = DRAFT_STATUS.EXPIRED
        n++
      }
    }
    return n
  }
  function size() {
    return drafts.size
  }

  return { createDraft, get, isExpired, setStatus, sweepExpired, size }
}

// ── Lifecycle ────────────────────────────────────────────────────────────────

/** Create + store a draft (optionally validated by its intent handler). */
function createDraftAction(store, registry, input) {
  const handler = registry.get(input.intentType)
  let missingFields = Array.isArray(input.missingFields) ? input.missingFields : []
  if (handler) {
    try {
      const v = handler.validate(input.payload || {})
      if (v && Array.isArray(v.missingFields)) missingFields = v.missingFields
    } catch {
      /* validation must never crash draft creation */
    }
  }
  return store.createDraft({ ...input, missingFields })
}

/** Human-readable preview text for a draft (handler-rendered, with safe fallback). */
function renderDraftPreview(draft, registry) {
  const handler = registry.get(draft.intentType)
  let body = null
  if (handler) {
    try {
      body = handler.renderPreview(draft.payload, draft)
    } catch {
      body = null
    }
  }
  if (typeof body !== 'string' || !body.trim()) {
    body = draft.preview || `Черновик действия: ${draft.intentType}`
  }
  const lines = [body.trim()]
  if (draft.missingFields.length) lines.push(`⚠️ Не хватает: ${draft.missingFields.join(', ')}`)
  if (draft.warnings.length) lines.push(`⚠️ ${draft.warnings.join('; ')}`)
  lines.push('Подтвердите действие ниже.')
  return lines.join('\n')
}

/** Usage/audit hook (TELEGRAM AI Wave 4). NON-SENSITIVE fields only — never payload/PII/provider output. */
function recordDraftEvent(deps, evt) {
  try {
    if (deps && typeof deps.recordDraftEvent === 'function') {
      deps.recordDraftEvent({ type: evt.type, intentType: evt.draft.intentType })
    }
  } catch {
    /* telemetry must never break the flow */
  }
}

/**
 * Confirm a draft → execute its intent (CRM write happens HERE, via deps the
 * caller injects, only after this explicit confirmation). Never throws. Refuses
 * unknown / cancelled / expired / unsupported drafts safely.
 */
async function handleDraftConfirm(store, registry, draftId, deps = {}) {
  const draft = store.get(draftId)
  if (!draft) {
    return { ok: false, status: 'unknown', message: 'Черновик не найден или устарел. Отправьте запрос заново.' }
  }
  if (draft.status === DRAFT_STATUS.CONFIRMED) {
    return { ok: true, status: DRAFT_STATUS.CONFIRMED, message: 'Это действие уже подтверждено.', draft }
  }
  if (draft.status === DRAFT_STATUS.CANCELLED) {
    return { ok: false, status: DRAFT_STATUS.CANCELLED, message: 'Черновик был отменён.', draft }
  }
  if (draft.status === DRAFT_STATUS.EXPIRED || store.isExpired(draft)) {
    store.setStatus(draftId, DRAFT_STATUS.EXPIRED)
    return { ok: false, status: DRAFT_STATUS.EXPIRED, message: 'Черновик устарел. Отправьте запрос заново.', draft }
  }
  const handler = registry.get(draft.intentType)
  if (!handler) {
    store.setStatus(draftId, DRAFT_STATUS.FAILED)
    return { ok: false, status: DRAFT_STATUS.FAILED, message: 'Тип действия пока не поддерживается.', draft }
  }
  try {
    const result = await handler.execute(draft, deps)
    store.setStatus(draftId, DRAFT_STATUS.CONFIRMED)
    recordDraftEvent(deps, { type: 'confirmed', draft })
    return { ok: true, status: DRAFT_STATUS.CONFIRMED, message: (result && result.message) || 'Готово.', result, draft }
  } catch {
    // Safe, content-free failure — never surface raw errors/provider output.
    store.setStatus(draftId, DRAFT_STATUS.FAILED)
    recordDraftEvent(deps, { type: 'failed', draft })
    return { ok: false, status: DRAFT_STATUS.FAILED, message: 'Не удалось выполнить действие. Попробуйте ещё раз.', draft }
  }
}

/** Cancel a draft (cannot cancel one already confirmed/executed). Never throws. */
function handleDraftCancel(store, draftId, deps = {}) {
  const draft = store.get(draftId)
  if (!draft) return { ok: false, status: 'unknown', message: 'Черновик не найден.' }
  if (draft.status === DRAFT_STATUS.CONFIRMED) {
    return { ok: false, status: DRAFT_STATUS.CONFIRMED, message: 'Действие уже выполнено — отмена недоступна.', draft }
  }
  store.setStatus(draftId, DRAFT_STATUS.CANCELLED)
  recordDraftEvent(deps, { type: 'cancelled', draft })
  return { ok: true, status: DRAFT_STATUS.CANCELLED, message: 'Черновик отменён.', draft }
}

/** Edit placeholder (real inline-edit UI lands in a later task). Never throws. */
function handleDraftEdit(store, draftId) {
  const draft = store.get(draftId)
  if (!draft) return { ok: false, status: 'unknown', message: 'Черновик не найден.' }
  return { ok: true, status: draft.status, message: EDIT_PLACEHOLDER_TEXT, draft }
}

// ── Built-in test intent (NON-AI, NO-OP) — validates the flow without CRM writes ──

function registerTestNoopIntent(registry) {
  registry.register(TEST_NOOP_INTENT, {
    label: 'Тестовый черновик',
    renderPreview: (payload) =>
      '🧪 <b>Тестовый черновик действия</b>\n\n' +
      'Проверка инфраструктуры подтверждения. Реальная запись в CRM не выполняется.\n' +
      `Заметка: ${String((payload && payload.note) || '—')}`,
    validate: () => ({ ok: true, missingFields: [] }),
    // NO-OP: confirms the lifecycle WITHOUT any CRM/provider call (boundary proof).
    execute: async () => ({ message: '✅ Тестовое действие подтверждено (запись в CRM не выполнялась).' }),
    requiredPermissions: [],
  })
  return registry
}

module.exports = {
  DRAFT_TTL_MS,
  DRAFT_CALLBACK_NS,
  DRAFT_CALLBACK_ACTIONS,
  DRAFT_STATUS,
  KNOWN_INTENTS,
  TEST_NOOP_INTENT,
  EDIT_PLACEHOLDER_TEXT,
  buildDraftCallback,
  parseDraftCallback,
  draftConfirmKeyboard,
  createIntentRegistry,
  createDraftStore,
  createDraftAction,
  renderDraftPreview,
  handleDraftConfirm,
  handleDraftCancel,
  handleDraftEdit,
  registerTestNoopIntent,
}
