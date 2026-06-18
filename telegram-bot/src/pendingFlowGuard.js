'use strict'

// TELEGRAM-PENDING-FLOW-CANCEL-OR-REPLACE-1 — when a clarification flow is active
// (e.g. "Когда показать объект?") and the user sends a NEW actionable request
// instead of the expected answer, ask whether to cancel/replace the old flow rather
// than blindly replying "Не понял дату" forever.
//
// PURE module: deterministic intent detection via the existing parsers (NO provider/
// LLM/tokens/ledger), Russian copy, callback helpers, and an in-memory conflict store
// (MVP — pending-flow state is itself in-memory today; a durable version is a future
// task). No secrets.

const crypto = require('crypto')
const { parseTextToTask } = require('./textToTask')
const { parseLeadText } = require('./textToLead')
// TELEGRAM-PARSE-FORWARDED-LEAD-1 — also recognize messy forwarded/copied lead text so a
// paste during a pending clarification triggers the replace prompt (no "Не понял дату" loop).
const { parseForwardedLead } = require('./forwardedLeadParser')
const { parseNoteText } = require('./textToNote')
const { parseShowingText } = require('./textToShowing')
const { parseClientUpdateText } = require('./textToClientUpdate')

const CONFLICT_TTL_MS = 30 * 60 * 1000
const PENDING_CALLBACK_NS = 'pending'
const PENDING_ACTIONS = ['replace_confirm', 'replace_continue', 'replace_cancel']

// Russian copy.
const PENDING_SUMMARY = {
  showing: 'создание показа — жду дату и время',
  lead_phone: 'добавление клиента — жду телефон',
  lead: 'добавление клиента — жду уточнение',
  // PENDING-ACTION-NEW-MESSAGE-UX-1 — a draft is waiting for a candidate/ambiguity selection.
  ambiguity: 'незавершённый черновик — жду выбор варианта',
}
const PENDING_REMINDER = {
  showing: 'Продолжаем прошлое действие. Напишите дату и время показа, например: 15.05 19:30.',
  lead_phone: 'Продолжаем прошлое действие. Укажите телефон клиента, например: +7 999 111 22 33.',
  lead: 'Продолжаем прошлое действие. Напишите запрошенные данные.',
}

function summarizePendingFlow(pendingType) {
  return PENDING_SUMMARY[pendingType] || 'незавершённое действие'
}
function reminderForPendingFlow(pendingType) {
  return PENDING_REMINDER[pendingType] || 'Продолжаем прошлое действие. Напишите запрошенные данные.'
}

/**
 * Deterministic detection of a NEW actionable intent (task/lead/note/showing/
 * client-update) in the text — used ONLY when a pending flow is active and the text
 * is NOT a valid clarification for it. Conservative: relies on the same parsers the
 * single-owner router uses, so it never invents an intent. Returns { owner } or null.
 */
function detectNewActionableIntent(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null // commands handled separately
  const task = parseTextToTask(raw)
  if (task && task.ok) return { owner: 'task' }
  if (parseLeadText(raw) || parseForwardedLead(raw)) return { owner: 'lead' }
  if (parseNoteText(raw)) return { owner: 'note' }
  if (parseShowingText(raw)) return { owner: 'showing' }
  if (parseClientUpdateText(raw)) return { owner: 'update_client' }
  return null
}

/**
 * Should we ask the replace/continue question? Yes when a pending flow is active, the
 * text is NOT a valid clarification for it, and it IS a new actionable intent.
 * `isClarification` is injected by the caller (it knows each flow's expected input).
 */
function shouldAskReplacePendingFlow(text, pending, isClarification) {
  if (!pending) return false
  if (typeof isClarification === 'function' && isClarification(text, pending.type)) return false
  return !!detectNewActionableIntent(text)
}

// ── Callback helpers (namespaced + length-safe) ───────────────────────────────
function buildPendingCallback(action, conflictId) {
  if (!PENDING_ACTIONS.includes(action)) throw new Error(`bad pending action: ${action}`)
  const data = `${PENDING_CALLBACK_NS}:${action}:${conflictId}`
  if (Buffer.byteLength(data, 'utf8') > 64) throw new Error('pending callback_data exceeds 64 bytes')
  return data
}
function parsePendingCallback(data) {
  if (typeof data !== 'string') return null
  const parts = data.split(':')
  if (parts.length !== 3) return null
  const [ns, action, conflictId] = parts
  if (ns !== PENDING_CALLBACK_NS) return null
  if (!PENDING_ACTIONS.includes(action)) return null
  if (!/^[A-Za-z0-9_-]{1,48}$/.test(conflictId)) return null
  return { ns, action, conflictId }
}
function buildReplacePendingKeyboard(conflictId) {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Отменить прошлое и начать новое', callback_data: buildPendingCallback('replace_confirm', conflictId) }],
        [{ text: 'Продолжить прошлое', callback_data: buildPendingCallback('replace_continue', conflictId) }],
        [{ text: 'Отмена', callback_data: buildPendingCallback('replace_cancel', conflictId) }],
      ],
    },
  }
}
function replacePromptText(pendingType) {
  return `У вас уже есть незавершённое действие: ${summarizePendingFlow(pendingType)}. Отменить его и начать новое?`
}

// PENDING-ACTION-NEW-MESSAGE-UX-1 — when a NEW actionable message arrives while a draft is waiting
// for a candidate/ambiguity selection, offer an explicit choice instead of hard-blocking. Reuses
// the same safe, length-guarded `pending:` callbacks (replace_confirm/continue/cancel) so the
// existing callback handler resolves all three branches.
function pendingActionChoicePrompt() {
  return 'У вас есть незавершённое действие. Что сделать с новым сообщением?'
}
function buildPendingActionChoiceKeyboard(conflictId) {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: '❌ Отменить старое и разобрать новое', callback_data: buildPendingCallback('replace_confirm', conflictId) }],
        [{ text: '✅ Вернуться к старому действию', callback_data: buildPendingCallback('replace_continue', conflictId) }],
        [{ text: '↩️ Оставить старое без изменений', callback_data: buildPendingCallback('replace_cancel', conflictId) }],
      ],
    },
  }
}

// ── In-memory conflict store (TTL) ────────────────────────────────────────────
function createConflictStore(opts = {}) {
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now()
  const ttlMs = typeof opts.ttlMs === 'number' && opts.ttlMs > 0 ? opts.ttlMs : CONFLICT_TTL_MS
  const genId = typeof opts.genId === 'function' ? opts.genId : () => crypto.randomBytes(6).toString('hex')
  const byChat = new Map() // chatId → conflict
  const byId = new Map() // conflictId → conflict

  function set(input) {
    // One active conflict per chat — replace any existing (no stacked prompts).
    const prev = byChat.get(String(input.chatId))
    if (prev) byId.delete(prev.id)
    const id = genId()
    const conflict = {
      id,
      chatId: String(input.chatId),
      pendingType: input.pendingType,
      originalText: input.originalText,
      detectedOwner: input.detectedOwner || null,
      createdAt: now(),
      expiresAt: now() + ttlMs,
    }
    byChat.set(conflict.chatId, conflict)
    byId.set(id, conflict)
    return conflict
  }
  function get(id) {
    const c = byId.get(id)
    if (!c) return null
    if (now() >= c.expiresAt) { byId.delete(id); if (byChat.get(c.chatId) === c) byChat.delete(c.chatId); return null }
    return c
  }
  function getByChat(chatId) {
    const c = byChat.get(String(chatId))
    if (!c) return null
    if (now() >= c.expiresAt) { byChat.delete(String(chatId)); byId.delete(c.id); return null }
    return c
  }
  function remove(id) {
    const c = byId.get(id)
    if (c) { byId.delete(id); if (byChat.get(c.chatId) === c) byChat.delete(c.chatId) }
  }
  return { set, get, getByChat, remove }
}

module.exports = {
  CONFLICT_TTL_MS,
  PENDING_CALLBACK_NS,
  PENDING_ACTIONS,
  detectNewActionableIntent,
  shouldAskReplacePendingFlow,
  summarizePendingFlow,
  reminderForPendingFlow,
  replacePromptText,
  buildPendingCallback,
  parsePendingCallback,
  buildReplacePendingKeyboard,
  createConflictStore,
  // PENDING-ACTION-NEW-MESSAGE-UX-1
  pendingActionChoicePrompt,
  buildPendingActionChoiceKeyboard,
}
