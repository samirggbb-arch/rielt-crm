'use strict'

// TELEGRAM-PARSE-FORWARDED-LEAD-1 — DETERMINISTIC cleaner + classifier for messy,
// forwarded / copied lead messages (WhatsApp paste, Avito/Cian/Domclick request text,
// a real Telegram forward). NO provider / NO LLM / NO tokens / NO ledger — pure string
// logic, fully unit-testable.
//
// It does NOT re-implement field extraction: it CLEANS the noisy source text, then
// delegates to the existing deterministic `parseLeadText` (textToLead.js) and augments
// the result with a source classification + a safe source preview. This keeps a single
// owner for the lead intent (no duplicate draft) and one place for phone/budget/rooms/
// intent/name logic.

const { parseLeadText, formatBudget } = require('./textToLead')

const INTENT_LABEL = { buy: 'Покупка', rent: 'Аренда', sell: 'Продажа', unknown: 'не определено' }

// Source classification → ru label shown on the draft card ("Источник: …").
const SOURCE_LABELS = {
  forwarded_telegram: 'пересланное сообщение',
  copied_message: 'скопированное сообщение',
  avito_like: 'заявка Авито',
  cian_like: 'заявка Циан',
  domclick_like: 'заявка Домклик',
  whatsapp_like: 'сообщение WhatsApp',
  unknown_lead_text: 'сообщение',
}

// Platform markers — checked against the ORIGINAL text (the cleaner may drop the label
// line, so classification must not depend on the cleaned output).
const PLATFORM_PATTERNS = [
  { source: 'avito_like', re: /(?<![\p{L}])авито(?![\p{L}])|avito\.[a-z]+/iu },
  { source: 'cian_like', re: /(?<![\p{L}])циан(?![\p{L}])|cian\.[a-z]+/iu },
  { source: 'domclick_like', re: /(?<![\p{L}])домклик(?![\p{L}])|domclick/iu },
  { source: 'whatsapp_like', re: /(?<![\p{L}])(?:whats?app|вотсап|ватсап)(?![\p{L}])|wa\.me/iu },
]

// A "Forwarded from …" / "Переслано от …" header line (whole line dropped). NOTE: JS
// `\b` is ASCII-only and breaks after Cyrillic, so use a Unicode letter lookahead.
const FORWARD_HEADER_RE = /^(?:forwarded\s+from|переслано|пересланн\p{L}*\s+сообщени\p{L}*|переслал\p{L}*)(?![\p{L}]).*/iu

// A standalone platform/label line with NO lead data (e.g. "Авито", "Новая заявка с Циан",
// "WhatsApp:"). Lines containing any digit (phone/budget) are always kept.
const LABEL_LINE_RE =
  /^(?:(?:нов\p{L}+\s+)?(?:заявк\p{L}*|отклик\p{L}*|сообщени\p{L}*|объявлени\p{L}*)\s*)?(?:с|из|от)?\s*(?:авито|avito|циан|cian|домклик|domclick|whats?app|вотсап|ватсап|telegram|телеграм\p{L}*)\s*[:!.-]*\s*$/iu

const PHONE_HINT_RE = /(?:\+7|\b8|\b7)[\s\-()]*\d{3}/

// Capitalized Cyrillic word that looks like a sentence-starter / filler, not a name.
const NOT_A_NAME = new Set([
  'Можно', 'Сегодня', 'Завтра', 'Здравствуйте', 'Привет', 'Добрый', 'Доброе', 'Доброго',
  'Спасибо', 'Пожалуйста', 'Срочно', 'Интересует', 'Нужна', 'Нужен', 'Нужно', 'Хочу', 'Хочет',
  'Ищу', 'Ищет', 'Куплю', 'Сниму', 'Сдам', 'Продам', 'Есть', 'Подскажите', 'Скажите',
  'Авито', 'Циан', 'Домклик', 'Заявка', 'Клиент', 'Телефон', 'Бюджет',
])

function metaIndicatesForward(meta) {
  if (!meta) return false
  if (meta.isForwarded === true) return true
  if (meta.source === 'forwarded_text' || meta.source === 'forwarded_telegram') return true
  return !!(meta.forward_origin || meta.forward_from || meta.forward_from_chat || meta.forward_sender_name || meta.forward_date)
}

/**
 * Clean noisy forwarded/copied lead text: drop forward headers / standalone platform
 * labels / URLs / emoji, normalize punctuation + whitespace, and de-duplicate repeated
 * lines. NEVER drops a line that carries digits (phone/budget). Returns '' for empty.
 */
function normalizeForwardedLeadText(text /*, meta */) {
  let s = String(text || '')
  if (!s.trim()) return ''
  s = s.replace(/\r\n?/g, '\n')
  // URLs (keep surrounding words).
  s = s.replace(/\b(?:https?:\/\/|www\.)\S+/gi, ' ').replace(/\b(?:t\.me|wa\.me)\/\S+/gi, ' ')
  // Emoji / pictographs / variation selectors / zero-width joiners.
  s = s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, ' ')
  // Fancy quotes + decorative bullets → spaces.
  s = s.replace(/[«»„“”"]/g, ' ').replace(/[•·▪▸►]+/g, ' ')

  const lines = s.split('\n').map((l) => l.replace(/[ \t]{2,}/g, ' ').trim())
  const kept = []
  const seen = new Set()
  for (const line of lines) {
    if (!line) continue
    const hasDigit = /\d/.test(line)
    if (!hasDigit && FORWARD_HEADER_RE.test(line)) continue
    if (!hasDigit && LABEL_LINE_RE.test(line)) continue
    const key = line.toLowerCase()
    if (seen.has(key)) continue // drop repeated lines (forwarded blocks often duplicate)
    seen.add(key)
    kept.push(line)
  }
  return kept.join('\n').replace(/\n{2,}/g, '\n').trim()
}

/** Classify the lead source from the ORIGINAL text + optional Telegram message meta. */
function detectLeadSource(text, meta) {
  const t = String(text || '')
  for (const p of PLATFORM_PATTERNS) if (p.re.test(t)) return p.source
  if (metaIndicatesForward(meta)) return 'forwarded_telegram'
  if (/(?<![\p{L}])(?:переслан\p{L}*|forwarded)(?![\p{L}])/iu.test(t)) return 'forwarded_telegram'
  // Pasted lead-like text with no platform / forward marker.
  if (PHONE_HINT_RE.test(t) || parseLeadText(normalizeForwardedLeadText(t))) return 'copied_message'
  return 'unknown_lead_text'
}

/** Name token directly before the phone ("… Артем +7 999 …") — robust for forwarded leads. */
function nameBeforePhone(text) {
  const m = String(text || '').match(
    /([А-ЯЁ][а-яё]{1,19})\s*[,:]?\s*(?:\+7|\b8|\b7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}(?!\d)/,
  )
  if (m && !NOT_A_NAME.has(m[1])) return m[1]
  return null
}

// Salvage a unit-less budget ("бюджет 70 000", "до 70 000") that parseLeadText skips
// (it requires a млн/тыс/к/₽ unit). Bounded by a budget lead-in word + a 4+ digit number
// so it never grabs phone digits. Returns rubles or null.
function salvageBudget(text) {
  const m = String(text || '').match(/(?:бюджет|до|за|цен\p{L}*)\s*[:\-]?\s*(\d[\d  ]{2,}\d)/iu)
  if (!m) return null
  const n = parseInt(m[1].replace(/\D/g, ''), 10)
  if (!Number.isFinite(n) || n < 5000 || n > 1e8) return null
  return n
}

function redactPreview(text) {
  return String(text || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .trim()
    .slice(0, 300)
}

/** True if the (cleaned) text or forward metadata looks like a real-estate lead. */
function isForwardedLeadCandidate(text, meta) {
  if (parseForwardedLead(text, meta)) return true
  return metaIndicatesForward(meta) && PHONE_HINT_RE.test(String(text || ''))
}

/**
 * Parse a messy forwarded/copied message into a parse_lead payload (superset of
 * parseLeadText). Returns null when the cleaned text is not lead-like.
 */
function parseForwardedLead(text, meta) {
  const cleaned = normalizeForwardedLeadText(text, meta)
  const base = parseLeadText(cleaned)
  if (!base) return null

  // Prefer a name adjacent to the phone (the realtor-forward convention) over the
  // conservative whole-text guess, which can latch onto a sentence-starter.
  const fullName = nameBeforePhone(cleaned) || base.fullName

  // Recover a unit-less budget the shared parser skips (e.g. "бюджет 70 000").
  const budget = base.budget != null ? base.budget : salvageBudget(cleaned)

  // Rent inference: in RU real estate a small budget (≤ 500k) is monthly rent, not a
  // purchase. Override a weak buy/unknown signal; never override an explicit SELL.
  let intent = base.intent
  if (budget != null && budget <= 500000 && intent !== 'sell') intent = 'rent'

  const source = detectLeadSource(text, meta)
  const missingFields = []
  if (!fullName) missingFields.push('fullName')
  if (!base.phone) missingFields.push('phone')

  return {
    ...base,
    fullName,
    budget,
    budgetLabel: budget != null ? formatBudget(budget) : base.budgetLabel,
    intent,
    intentLabel: INTENT_LABEL[intent],
    source,
    sourceLabel: SOURCE_LABELS[source] || SOURCE_LABELS.unknown_lead_text,
    sourceTextPreview: redactPreview(String(text || '').trim()),
    normalizedText: cleaned.slice(0, 500),
    missingFields,
  }
}

module.exports = {
  normalizeForwardedLeadText,
  detectLeadSource,
  parseForwardedLead,
  isForwardedLeadCandidate,
  // exported for tests
  nameBeforePhone,
  metaIndicatesForward,
  SOURCE_LABELS,
}
