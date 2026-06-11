'use strict'

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — DETERMINISTIC (rules-based) parser that
// turns a free-text Telegram message into an `update_client` draft payload. NO
// provider / NO LLM / NO tokens / NO ledger — pure string logic, fully
// unit-testable. Mirrors textToTask/textToLead/textToNote/textToShowing.
//
// Conservative on purpose: it only treats a message as a client update when there
// is BOTH a resolvable client target AND an explicit update marker ("теперь",
// "обнови", "измени", "новый телефон", "статус", a temperature word, "передумал",
// "больше не"). Otherwise null, so it never hijacks task/lead/note/showing/chatter.
//
// Safe field mapping (Client model has phone/status/budget/notes only): phone,
// budget and status map to structured columns; everything else (preferences,
// intent, free text) folds into a NOTE appended server-side. No schema invented.
//
// NOTE: Unicode word boundaries use `(?<![\p{L}])` / `(?![\p{L}])` with `u`.

const UPDATE_MARKER_RE =
  /(?<![\p{L}])(?:теперь|обнов(?:и|ить|ите)|измен(?:и|ить|ите)|поменя(?:й|ть|йте)|передума(?:л|ла|ли)|нов(?:ый|ое)\s+(?:телефон|номер)|статус)(?![\p{L}])/iu
const BOLSHE_NE_RE = /(?<![\p{L}])больше\s+не(?![\p{L}])/iu
const STATUS_WORD_RE = /(?<![\p{L}])(?:горяч\p{L}*|тёпл\p{L}*|тепл\p{L}*|холодн\p{L}*|закрыт\p{L}*)(?![\p{L}])/iu
const STATUS_WORD_GLOBAL = new RegExp(STATUS_WORD_RE.source, 'giu')

const BUY_RE = /(?<![\p{L}])(?:купить|куплю|покупк\p{L}*|вторичк\p{L}*|новостройк\p{L}*|ипотек\p{L}*)(?![\p{L}])/iu
const RENT_RE = /(?<![\p{L}])(?:снять|сним\p{L}*|аренд\p{L}*|съём|съем)(?![\p{L}])/iu
const SELL_RE = /(?<![\p{L}])(?:продать|продаж\p{L}*)(?![\p{L}])/iu

// Capitalized first-word verbs/markers/sources that are NOT client names.
const NAME_STOPLIST = new Set([
  'Обнови', 'Обновить', 'Измени', 'Изменить', 'Поменяй', 'Клиент', 'Теперь', 'Статус', 'Бюджет', 'Район',
  'Ипотека', 'Новый', 'Новое', 'Телефон', 'Номер', 'Авито', 'Циан', 'ЦИАН', 'Юла', 'Передумал', 'Больше',
])
const TARGET_PREP_RE = /^(?:у|по|обнов\p{L}*|измен\p{L}*|поменя\p{L}*|клиент\p{L}*)$/iu
const LOCATION_BEFORE_RE =
  /^(?:на|улиц\p{L}*|ул\.?|кварти\p{L}*|кв\.?|дом\p{L}*|проспект\p{L}*|переул\p{L}*|пер\.?|шоссе|бульвар\p{L}*|мкр\p{L}*|жк)$/iu

const PHONE_RE = /(?:\+7|\b8|\b7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}(?!\d)/
const BUDGET_RE = /(\d[\d\s.,]*)\s*(млрд|млн|миллион\p{L}*|тысяч\p{L}*|тыс\.?|к(?![\p{L}])|k(?![\p{L}])|₽|руб\p{L}*)/giu

function extractPhone(text) {
  const m = text.match(PHONE_RE)
  if (!m) return null
  const digits = m[0].replace(/\D/g, '')
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return `+7${digits.slice(1)}`
  if (digits.length === 10) return `+7${digits}`
  return null
}

function extractBudget(text) {
  const re = new RegExp(BUDGET_RE.source, 'giu')
  let m
  while ((m = re.exec(text)) !== null) {
    const value = parseFloat(m[1].replace(/\s/g, '').replace(',', '.'))
    if (!Number.isFinite(value)) continue
    const unit = m[2].toLowerCase()
    let mult
    if (unit.startsWith('млрд')) mult = 1e9
    else if (unit.startsWith('млн') || unit.startsWith('миллион')) mult = 1e6
    else if (unit.startsWith('тыс') || unit.startsWith('тысяч')) mult = 1e3
    else if (unit === 'к' || unit === 'k') { if (value < 10) continue; mult = 1e3 }
    else mult = 1
    return Math.round(value * mult)
  }
  return null
}

function extractStatus(text) {
  const m = text.match(STATUS_WORD_RE)
  if (!m) return null
  const w = m[0].toLowerCase()
  if (w.startsWith('горяч')) return 'Hot'
  if (w.startsWith('тёпл') || w.startsWith('тепл')) return 'Warm'
  if (w.startsWith('холодн')) return 'Cold'
  if (w.startsWith('закрыт')) return 'Closed'
  return null
}

function classifyIntent(text) {
  if (SELL_RE.test(text)) return 'sell'
  if (RENT_RE.test(text)) return 'rent'
  if (BUY_RE.test(text)) return 'buy'
  return 'unknown'
}

/** Best-effort target client-name token (raw form, possibly inflected). */
function guessClientQuery(text) {
  const tokens = text.split(/\s+/)
  const candidates = []
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i].replace(/[«»"().,!?;:]/g, '')
    if (!/^[А-ЯЁ][а-яё]{1,19}$/.test(tok)) continue
    if (NAME_STOPLIST.has(tok)) continue
    const prev = (tokens[i - 1] || '').replace(/[«»"().,!?;:]/g, '')
    if (LOCATION_BEFORE_RE.test(prev)) continue
    const afterPrep = TARGET_PREP_RE.test(prev)
    candidates.push({ tok, afterPrep, leading: i === 0 })
  }
  const strong = candidates.find((c) => c.afterPrep || c.leading)
  if (strong) return strong.tok
  return candidates.length ? candidates[0].tok : null
}

/** Strip Russian case endings so substring search finds the nominative ("Анны"→"Анн"). */
function stemName(name) {
  if (typeof name !== 'string') return ''
  let s = name
  if (s.length > 3 && /[аяыиуюео]$/iu.test(s)) s = s.slice(0, -1)
  return s
}

/** Isolate the update body (after ":" or with the leading target phrase removed). */
function extractUpdateBody(raw) {
  const colonIdx = raw.indexOf(':')
  if (colonIdx >= 0) return raw.slice(colonIdx + 1).trim()
  // NOTE: `\b` is ASCII-only and does NOT work after Cyrillic — use `(?![\p{L}])`.
  return raw
    .replace(/^(?:у|по)\s+[А-ЯЁ][а-яё]+(?![\p{L}])/iu, '')
    .replace(/^(?:обнов\p{L}*|измен\p{L}*|поменя\p{L}*)\s+[А-ЯЁ][а-яё]+(?![\p{L}])/iu, '')
    .replace(/^клиент\p{L}*\s+[А-ЯЁ][а-яё]+(?![\p{L}])/iu, '')
    .replace(/^[А-ЯЁ][а-яё]+(?![\p{L}])/u, '')
    .trim()
}

/**
 * Parse a message into an update_client payload.
 * Returns null (not a client update) or { intent:'update_client', ... }.
 */
function parseClientUpdateText(text, _options = {}) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null

  const hasMarker = UPDATE_MARKER_RE.test(raw) || BOLSHE_NE_RE.test(raw) || STATUS_WORD_RE.test(raw)
  if (!hasMarker) return null

  const clientQuery = guessClientQuery(raw)
  if (!clientQuery) return null // no resolvable target → not an actionable update

  const phone = extractPhone(raw)
  const budget = extractBudget(raw)
  const status = extractStatus(raw)
  const intent = classifyIntent(raw)

  const body = extractUpdateBody(raw)
  // Leftover descriptive content (beyond recognized structured tokens) → keep as a note.
  const residual = body
    .replace(PHONE_RE, ' ')
    .replace(new RegExp(BUDGET_RE.source, 'giu'), ' ')
    .replace(STATUS_WORD_GLOBAL, ' ')
    .replace(/(?<![\p{L}])(?:теперь|бюджет\p{L}*|статус\p{L}*|нов(?:ый|ое)|телефон\p{L}*|номер\p{L}*|на|и|до|за|руб\p{L}*|₽|измен\p{L}*|обнов\p{L}*|поменя\p{L}*)(?![\p{L}])/giu, ' ')
    .replace(/[^\p{L}]+/gu, ' ')
    .trim()
  const hasDescriptive = residual.split(/\s+/).some((w) => w.length >= 3)
  const noteText = hasDescriptive && body ? body.replace(/\s{2,}/g, ' ').trim().slice(0, 500) : null

  const updates = {}
  if (phone) updates.phone = phone
  if (budget != null) updates.budget = budget
  if (status) updates.status = status
  if (intent !== 'unknown') updates.intent = intent
  if (noteText) updates.noteText = noteText

  const hasUpdate = !!(phone || budget != null || status || noteText)

  const missingFields = []
  if (!clientQuery) missingFields.push('client')
  if (!hasUpdate) missingFields.push('update')

  const confidence = clientQuery && hasUpdate ? 0.9 : 0.6

  return {
    intent: 'update_client',
    clientQuery,
    clientStem: stemName(clientQuery),
    updates,
    rawText: raw.slice(0, 500),
    missingFields,
    confidence,
  }
}

module.exports = {
  parseClientUpdateText,
  // exported for tests
  extractPhone,
  extractBudget,
  extractStatus,
  classifyIntent,
  guessClientQuery,
  stemName,
}
