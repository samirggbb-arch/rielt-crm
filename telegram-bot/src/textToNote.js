'use strict'

// TELEGRAM-ADD-NOTE-1 — DETERMINISTIC (rules-based) parser that turns a free-text
// Telegram message into an `add_note` draft payload. NO provider / NO LLM / NO
// tokens / NO ledger — pure string logic, fully unit-testable. Mirrors
// textToTask.js / textToLead.js conventions.
//
// Conservative on purpose: it only treats a message as a note when there is a
// note trigger ("заметка"/"запиши"/…) OR an entity marker ("по клиенту/объекту/
// сделке", "по <Имя>:") together with a clear note body (after ":" or ", что …").
// It returns null otherwise, so it never hijacks the task flow or the inbound-lead
// flow (both run first) nor ordinary chatter.
//
// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic, so word
// boundaries use Unicode lookarounds `(?<![\p{L}])` / `(?![\p{L}])` with `u`.

const NOTE_TRIGGER_RE = /(?<![\p{L}])(?:заметк\p{L}*|пометк\p{L}*|запиши|запомни|отметь|добав(?:ь|ить)\s+заметку)(?![\p{L}])/iu
const NOTE_TRIGGER_GLOBAL = /(?<![\p{L}])(?:заметк\p{L}*|пометк\p{L}*|запиши|запомни|отметь|добав(?:ь|ить)\s+заметку)(?![\p{L}])/giu

const ENTITY_DEAL_RE = /(?<![\p{L}])сделк\p{L}*/iu
const ENTITY_PROPERTY_RE = /(?<![\p{L}])(?:объект\p{L}*|кварти\p{L}*|кв\.|дом\p{L}*)/iu
const ENTITY_CLIENT_RE = /(?<![\p{L}])клиент\p{L}*/iu
// Bare "по <Имя>" (capitalized) is a target spec even without an entity word.
const BARE_TARGET_RE = /(?<![\p{L}])по\s+[А-ЯЁ]/u

// Words stripped when isolating the target query.
const TARGET_STRIP_RE = /(?<![\p{L}])(?:по|клиент\p{L}*|объект\p{L}*|кварти\p{L}*|кв\.|сделк\p{L}*|с|у)(?![\p{L}])/giu

function trimPunct(s) {
  return s.replace(/[«»":,;.!?]+/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

/**
 * Parse a message into an add_note payload.
 * Returns:
 *   - null                       → not a note intent (let other handlers run);
 *   - { intent:'add_note', ... } → a normalized note draft payload.
 */
function parseNoteText(text, _options = {}) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null

  const hasTrigger = NOTE_TRIGGER_RE.test(raw)
  const hasEntityWord = ENTITY_DEAL_RE.test(raw) || ENTITY_PROPERTY_RE.test(raw) || ENTITY_CLIENT_RE.test(raw)
  const hasBareTarget = BARE_TARGET_RE.test(raw)
  const hasMarker = hasEntityWord || hasBareTarget

  // Body separator: a colon, or "…, что …".
  const colonIdx = raw.indexOf(':')
  const chtoMatch = raw.match(/,\s*что(?![\p{L}])\s*/iu)
  const hasSeparator = colonIdx >= 0 || !!chtoMatch

  // Detection: a trigger word, OR an entity/target marker WITH a clear note body.
  const isNote = hasTrigger || (hasMarker && hasSeparator)
  if (!isNote) return null

  // Split target spec from note body.
  let targetPart = raw
  let noteText = null
  if (colonIdx >= 0) {
    targetPart = raw.slice(0, colonIdx)
    noteText = raw.slice(colonIdx + 1).trim()
  } else if (chtoMatch) {
    targetPart = raw.slice(0, chtoMatch.index)
    noteText = raw.slice(chtoMatch.index + chtoMatch[0].length).trim()
  }
  if (!noteText) noteText = null

  // Entity type from the target spec (deal > property > client > bare-name client).
  let entityType = 'unknown'
  if (ENTITY_DEAL_RE.test(targetPart)) entityType = 'deal'
  else if (ENTITY_PROPERTY_RE.test(targetPart)) entityType = 'property'
  else if (ENTITY_CLIENT_RE.test(targetPart)) entityType = 'client'

  // Isolate the target query (name/address) from the target spec.
  let targetQuery = trimPunct(targetPart.replace(NOTE_TRIGGER_GLOBAL, ' ').replace(TARGET_STRIP_RE, ' '))
  if (!targetQuery) targetQuery = null

  // Bare "по <Имя>" with a capitalized first word → treat as a client target.
  if (entityType === 'unknown' && targetQuery && /^[А-ЯЁ][а-яё]/u.test(targetQuery)) entityType = 'client'

  const missingFields = []
  if (!noteText) missingFields.push('noteText')
  if (!targetQuery) missingFields.push('target')

  const confidence = hasTrigger && targetQuery && noteText ? 0.9 : 0.6

  return {
    intent: 'add_note',
    entityType,
    targetQuery: targetQuery ? targetQuery.slice(0, 80) : null,
    noteText: noteText ? noteText.slice(0, 2000) : null,
    rawText: raw.slice(0, 500),
    missingFields,
    confidence,
  }
}

module.exports = {
  parseNoteText,
}
