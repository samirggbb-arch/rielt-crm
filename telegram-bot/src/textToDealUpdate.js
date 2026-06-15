'use strict'

// AI-DEAL-UPDATE-FLOW-1 — DETERMINISTIC (rules-based) parser that turns a free-text
// Telegram message about an EXISTING deal changing (budget, narrowed preference,
// district, refusal) into a confirm-gated `deal_update` payload. NO provider / NO
// LLM / NO tokens / NO ledger — pure string logic, fully unit-testable. Mirrors
// textToTask / textToLead / textToNote / textToShowing / textToClientUpdate.
//
// CONSERVATIVE & NON-OVERLAPPING BY DESIGN. The existing `update_client` flow already
// owns the markers "теперь/обнови/измени/поменяй/передумал/больше не/статус/<temp>"
// (with tests pinning "передумал" and "больше не"). To never break it, deal-update
// triggers ONLY on signals update_client does NOT claim:
//   • budget CHANGE verb + amount  (поднял/повысил/увеличил/снизил/понизил/уменьшил … 90к)
//   • narrowed preference          (хочет/рассматривает/интересует/смотрит/ищет … ТОЛЬКО X)
//   • district change              (сменил/поменял/новый РАЙОН)
//   • refusal                      (отказ/отказался/отказалась)
// Anything else → null, so it never hijacks task/lead/note/showing/update_client/chatter.
//
// Safe field mapping (Deal has budget/notes/stage/status): budget → structured column;
// preference/district → appended NOTE; refusal → the validated rent `reject` stage. No
// schema invented. Unicode word boundaries use `(?<![\p{L}])` / `(?![\p{L}])` with `u`.

const BUDGET_VERB_RE =
  /(?<![\p{L}])(?:подн(?:ял|яла|яли|имет|имут|ять)|повыс(?:ил|ила|или|ит|ить)|увелич(?:ил|ила|или|ит|ить)|сниз(?:ил|ила|или|ит|ить)|пониз(?:ил|ила|или|ит|ить)|уменьш(?:ил|ила|или|ит|ить))(?![\p{L}])/iu

const PREFERENCE_RE =
  /(?<![\p{L}])(?:хочет|хотят|рассматрива\p{L}*|интересу\p{L}*|смотр\p{L}*|ищет|нужн\p{L}*)\s+только(?![\p{L}])/iu

const DISTRICT_RE =
  /(?<![\p{L}])(?:смен(?:ил|ила|или)\s+район|поменя(?:л|ла|ли)\s+район|нов(?:ый|ое)\s+район|друг(?:ой|ом)\s+район)\p{L}*/iu

const REFUSAL_RE =
  /(?<![\p{L}])(?:отказ|отказ(?:ался|алась|ались)|расхотел\p{L}*)(?![\p{L}])/iu

// Budget amounts: same proven shape as textToClientUpdate (the "к" guard rejects "до 2к комнаты").
const BUDGET_RE = /(\d[\d\s.,]*)\s*(млрд|млн|миллион\p{L}*|тысяч\p{L}*|тыс\.?|к(?![\p{L}])|k(?![\p{L}])|₽|руб\p{L}*)/giu

// Capitalized first-word verbs/markers/sources that are NOT client names.
const NAME_STOPLIST = new Set([
  'Отказ', 'Отказался', 'Отказалась', 'Поднял', 'Поднялся', 'Повысил', 'Снизил', 'Снизился',
  'Понизил', 'Увеличил', 'Уменьшил', 'Сменил', 'Поменял', 'Бюджет', 'Район', 'Клиент', 'Новый',
  'Новое', 'Хочет', 'Рассматривает', 'Интересует', 'Передумал', 'Больше', 'Теперь', 'Статус',
])
const TARGET_PREP_RE = /^(?:у|по|для|от)$/iu
const LOCATION_BEFORE_RE =
  /^(?:на|улиц\p{L}*|ул\.?|кварти\p{L}*|кв\.?|дом\p{L}*|проспект\p{L}*|переул\p{L}*|пер\.?|шоссе|бульвар\p{L}*|мкр\p{L}*|жк)$/iu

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

/** Strip Russian case endings so substring search finds the nominative ("Тимура"→"Тимур"). */
function stemName(name) {
  if (typeof name !== 'string') return ''
  let s = name
  if (s.length > 3 && /[аяыиуюео]$/iu.test(s)) s = s.slice(0, -1)
  return s
}

/** A concise note body for preference/district updates: the message minus a leading name/prep. */
function extractNoteBody(raw) {
  return raw
    .replace(/^(?:у|по|для|от)\s+[А-ЯЁ][а-яё]+(?![\p{L}])/iu, '')
    .replace(/^[А-ЯЁ][а-яё]+(?![\p{L}])/u, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/**
 * Parse a message into a deal_update payload.
 * Returns null (not a deal update) or { intent:'deal_update', ... }.
 */
function parseDealUpdateText(text, _options = {}) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null

  const hasRefusal = REFUSAL_RE.test(raw)
  const hasBudgetVerb = BUDGET_VERB_RE.test(raw)
  const hasPreference = PREFERENCE_RE.test(raw)
  const hasDistrict = DISTRICT_RE.test(raw)
  if (!hasRefusal && !hasBudgetVerb && !hasPreference && !hasDistrict) return null

  const clientQuery = guessClientQuery(raw)

  // Refusal is the dominant, exclusive op (the deal is being closed/rejected).
  if (hasRefusal) {
    const operations = { refuse: true, reason: raw.slice(0, 500) }
    return buildPayload({ raw, clientQuery, operations })
  }

  const budget = hasBudgetVerb ? extractBudget(raw) : null
  const noteText = hasPreference || hasDistrict ? extractNoteBody(raw).slice(0, 500) : null

  const operations = {}
  if (budget != null) operations.budget = budget
  if (noteText) operations.noteAppend = noteText

  if (operations.budget == null && !operations.noteAppend) return null
  return buildPayload({ raw, clientQuery, operations })
}

function buildPayload({ raw, clientQuery, operations }) {
  const missingFields = []
  if (!clientQuery) missingFields.push('client')
  const actionable = operations.refuse || operations.budget != null || !!operations.noteAppend
  if (!actionable) missingFields.push('update')
  return {
    intent: 'deal_update',
    clientQuery,
    clientStem: stemName(clientQuery),
    operations,
    rawText: raw.slice(0, 500),
    missingFields,
    confidence: clientQuery && actionable ? 0.9 : 0.6,
  }
}

module.exports = {
  parseDealUpdateText,
  // exported for tests
  extractBudget,
  guessClientQuery,
  stemName,
  BUDGET_VERB_RE,
  PREFERENCE_RE,
  DISTRICT_RE,
  REFUSAL_RE,
}
