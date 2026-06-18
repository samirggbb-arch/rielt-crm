'use strict'

// TELEGRAM-INBOUND-LEAD-FROM-TEXT-1 — DETERMINISTIC (rules-based) parser that
// turns a free-text / forwarded Telegram message into a `parse_lead` draft
// payload. NO provider / NO LLM / NO tokens / NO ledger — pure string logic,
// fully unit-testable. It mirrors textToTask.js conventions.
//
// Conservative on purpose: it only treats a message as a lead when there is a
// clear lead signal (lead keyword, or a phone together with a budget/rooms/
// intent). It returns null otherwise, so it never hijacks the text-to-task flow
// (which runs first anyway) nor ordinary chatter. The bot only auto-creates a
// confirm-draft when BOTH a name and a phone were parsed (the existing
// /telegram/bot/leads endpoint requires them); weaker leads fall through to the
// existing intake unchanged.
//
// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic, so word
// boundaries use Unicode lookarounds `(?<![\p{L}])` / `(?![\p{L}])` with `u`.

// Lead keywords — explicit "this is a lead/client" signals.
// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — added `покупател*` so "потенциальный покупатель" / "добавь
// покупателя" register as a lead (the create aliases "создать/создай/добавь/сохрани/внеси лида"
// already match via `лид*`).
const LEAD_KEYWORD_RE =
  /(?<![\p{L}])(?:лид\p{L}*|клиент\p{L}*|покупател\p{L}*|ищ(?:ет|у|em)|подбер\p{L}*|интересу(?:ет|ется|юсь)|хоч(?:ет|у)\s+(?:купить|снять|арендовать)|сним(?:ет|у|ает)|снять|купить|куплю|продать|продаёт|продает|аренд\p{L}*|ипотек\p{L}*|нужн\p{L}*\s+(?:кварти\p{L}*|студи\p{L}*|комнат\p{L}*|дом\p{L}*))(?![\p{L}])/iu

// Intent classification.
const BUY_RE = /(?<![\p{L}])(?:купить|куплю|покупк\p{L}*|приобрес\p{L}*|ипотек\p{L}*|интересу\p{L}*)(?![\p{L}])/iu
const RENT_RE = /(?<![\p{L}])(?:снять|сним(?:ет|у|ает)|аренд\p{L}*|съём|съем|снимет)(?![\p{L}])/iu
const SELL_RE = /(?<![\p{L}])(?:продать|продаёт|продает|продаж\p{L}*|выставить\s+на\s+продажу)(?![\p{L}])/iu

const INTENT_LABEL = { buy: 'Покупка', rent: 'Аренда', sell: 'Продажа', unknown: 'не определено' }

// Source words / sentence-initial verbs that look capitalized but are NOT names.
const NAME_STOPLIST = new Set([
  'Авито', 'Авита', 'Циан', 'Цian', 'ЦИАН', 'Юла', 'Домклик', 'ДомКлик', 'Лид', 'Клиент', 'Телефон', 'Бюджет',
  'Хочу', 'Ищу', 'Нужна', 'Нужен', 'Нужно', 'Куплю', 'Продам', 'Сниму', 'Сдам', 'Сдаю', 'Срочно', 'Есть',
  'Привет', 'Здравствуйте', 'Спасибо', 'Добрый', 'Интересует', 'Подбери', 'Ищет', 'Хочет',
  // PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — pronouns / sentence-initial imperatives that
  // appear in messy forwarded text and must NOT be mistaken for a client name. When the only
  // capitalized tokens are these, the lead has no usable name → it escalates to the AI fallback
  // instead of producing a fast draft with a garbage name.
  'Мне', 'Меня', 'Её', 'Его', 'Ему', 'Ей', 'Им', 'Он', 'Она', 'Они', 'Мы', 'Вы',
  'Добавь', 'Добавьте', 'Внеси', 'Внесите', 'Запиши', 'Запишите', 'Разбери', 'Разберите',
  'Запомни', 'Переслали', 'Пишет', 'Говорит', 'Просит', 'Это', 'Там', 'Потом',
])

// Location prepositions/nouns — a capitalized word after these is an ADDRESS,
// not a client name (mirrors textToTask.js).
const LOCATION_BEFORE_RE =
  /^(?:на|по|в|во|улиц\p{L}*|ул\.?|кварти\p{L}*|кв\.?|дом\p{L}*|проспект\p{L}*|пр-?т|переул\p{L}*|пер\.?|шоссе|бульвар\p{L}*|мкр\p{L}*|жк|район\p{L}*)$/iu

// ── Field extractors ──────────────────────────────────────────────────────────

/** Extract + normalize a Russian phone (+7XXXXXXXXXX). Returns null if none. */
function extractPhone(text) {
  // Candidate: an optional +7/8/7 country code then 10 national digits, with
  // common separators. Requires the leading code so budgets aren't matched.
  const m = text.match(/(?:\+7|\b8|\b7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}(?!\d)/)
  if (!m) return null
  const digits = m[0].replace(/\D/g, '')
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return `+7${digits.slice(1)}`
  if (digits.length === 10) return `+7${digits}`
  return null
}

// PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — explicit NEGATION of a property format must
// never be extracted as a positive target ("не студию" ≠ "студия", "не однушку" ≠ "1-комн").
// We blank out negated format spans before extraction and report whether a negation was seen
// (used to lower confidence). Covers: студия, однушка/двушка/трёшка/…, 1-к/1-комн/…,
// одно/двух/трёхкомнатную, комната.
const FORMAT_TOKEN_SRC =
  '(?:(?:одно|двух|тр[её]х|четыр[её]х|пяти)комнатн\\p{L}*|студи\\p{L}*|(?:одн|дв|тр[её]|четыр[её]|пят)ушк\\p{L}*|комнат\\p{L}*|[1-5]\\s*-?\\s*(?:к(?![\\p{L}])|комн\\p{L}*|кк(?![\\p{L}])))'
const NEGATED_FORMAT_RE = new RegExp(`(?<![\\p{L}])не\\s+${FORMAT_TOKEN_SRC}`, 'giu')

/** Blank out "не <format>" spans. Returns { cleaned, negated }. */
function stripNegatedFormats(text) {
  let negated = false
  const cleaned = String(text).replace(NEGATED_FORMAT_RE, (m) => {
    negated = true
    return ' '.repeat(m.length) // preserve offsets; positive formats are unaffected
  })
  return { cleaned, negated }
}

// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — human labels for explicitly negated formats, so the AI lead
// card can render "Формат: не студия" / "Не подходит: студия, однушка" instead of dropping the
// constraint. Each pattern maps a negated mention to a normalized label.
const NEGATED_FORMAT_LABELS = [
  [/(?<![\p{L}])не\s+студи\p{L}*/iu, 'студия'],
  [/(?<![\p{L}])не\s+(?:однушк\p{L}*|однокомнатн\p{L}*|1\s*-?\s*(?:к(?![\p{L}])|комн\p{L}*|кк(?![\p{L}])))/iu, 'однушка'],
  [/(?<![\p{L}])не\s+(?:двушк\p{L}*|двухкомнатн\p{L}*|2\s*-?\s*(?:к(?![\p{L}])|комн\p{L}*|кк(?![\p{L}])))/iu, 'двушка'],
  [/(?<![\p{L}])не\s+(?:тр[её]шк\p{L}*|тр[её]хкомнатн\p{L}*|3\s*-?\s*(?:к(?![\p{L}])|комн\p{L}*|кк(?![\p{L}])))/iu, 'трёшка'],
  [/(?<![\p{L}])не\s+комнат\p{L}*/iu, 'комната'],
]

/** Human labels of the formats explicitly negated in the text, in order of appearance. */
function extractNegatedFormatLabels(text) {
  const s = String(text || '')
  const hits = []
  for (const [re, label] of NEGATED_FORMAT_LABELS) {
    const m = s.match(re)
    if (m && !hits.some((h) => h.label === label)) hits.push({ label, index: m.index })
  }
  return hits.sort((a, b) => a.index - b.index).map((h) => h.label)
}

/**
 * Extract rooms / property format. Returns { rooms:number|null, propertyType:string|null, negated:boolean }.
 * Handles "студия", "1к/2к", "1-комнатная", "однушка/двушка/трёшка", "комната",
 * "дом", "коммерция". "2к" is rooms (not budget) because budget "к" needs >= 10.
 * Explicitly negated formats ("не студию") are ignored and flagged via `negated`.
 */
function extractPropertyFormat(text) {
  const { cleaned, negated } = stripNegatedFormats(text)
  if (/(?<![\p{L}])студи\p{L}*(?![\p{L}])/iu.test(cleaned)) return { rooms: 0, propertyType: 'студия', negated }
  const word = cleaned.match(/(?<![\p{L}])(?:одн|дв|тр[её]|четыр[её]|пят)(?:ушк\p{L}*)(?![\p{L}])/iu)
  if (word) {
    const w = word[0].toLowerCase()
    const n = w.startsWith('одн') ? 1 : w.startsWith('дв') ? 2 : w.startsWith('тр') ? 3 : w.startsWith('четыр') ? 4 : 5
    return { rooms: n, propertyType: `${n}-комн`, negated }
  }
  const num = cleaned.match(/(?<![\p{L}\p{N}])([1-5])\s*-?\s*(?:к(?![\p{L}])|комн\p{L}*|кк(?![\p{L}]))/iu)
  if (num) {
    const n = parseInt(num[1], 10)
    return { rooms: n, propertyType: `${n}-комн`, negated }
  }
  if (/(?<![\p{L}])комнат\p{L}*(?![\p{L}])/iu.test(cleaned)) return { rooms: null, propertyType: 'комната', negated }
  if (/(?<![\p{L}])коммерц\p{L}*(?![\p{L}])/iu.test(cleaned)) return { rooms: null, propertyType: 'коммерция', negated }
  if (/(?<![\p{L}])(?:дом|коттедж\p{L}*|таунхаус\p{L}*)(?![\p{L}])/iu.test(cleaned)) return { rooms: null, propertyType: 'дом', negated }
  return { rooms: null, propertyType: null, negated }
}

/** Extract budget in rubles. "до 70 тысяч"/"70к"/"8 млн"/"бюджет 5 млн". null if none. */
function extractBudget(text) {
  const re = /(\d[\d\s.,]*)\s*(млрд|млн|тысяч\p{L}*|тыс\.?|к(?![\p{L}])|k(?![\p{L}])|₽|руб\p{L}*)/giu
  let match
  while ((match = re.exec(text)) !== null) {
    const numRaw = match[1].replace(/\s/g, '').replace(',', '.')
    const value = parseFloat(numRaw)
    if (!Number.isFinite(value)) continue
    const unit = match[2].toLowerCase()
    let mult
    if (unit.startsWith('млрд')) mult = 1e9
    else if (unit.startsWith('млн')) mult = 1e6
    else if (unit.startsWith('тыс') || unit.startsWith('тысяч')) mult = 1e3
    else if (unit === 'к' || unit === 'k') {
      // "2к" is rooms, not budget — only treat as thousands when value >= 10.
      if (value < 10) continue
      mult = 1e3
    } else mult = 1 // ₽ / руб
    return Math.round(value * mult)
  }
  return null
}

/** Format a ruble budget for the preview. */
function formatBudget(value) {
  if (value == null) return null
  if (value >= 1e6) {
    const m = value / 1e6
    return `${Number.isInteger(m) ? m : m.toFixed(1)} млн ₽`
  }
  if (value >= 1e3) return `${Math.round(value / 1e3)} тыс ₽`
  return `${value} ₽`
}

/** Best-effort location/area phrase. */
function extractArea(text) {
  const m = text.match(
    /(?:район[^,.;!?]*|кварта\p{L}[^,.;!?]*|мкр[^,.;!?]*|на\s+[А-ЯЁ][^,.;!?]*|ул\.?\s*[А-ЯЁ][^,.;!?]*|улиц\p{L}*\s+[А-ЯЁ][^,.;!?]*|(?<![\p{L}])(?:около\s+)?центр\p{L}*[^,.;!?]*)/iu,
  )
  return m ? m[0].trim().replace(/\s{2,}/g, ' ').slice(0, 120) : null
}

/** Conservative client-name guess (Cyrillic given name), excluding sources/addresses. */
function guessLeadName(text) {
  const tokens = text.split(/\s+/)
  const candidates = []
  for (let i = 0; i < tokens.length; i++) {
    const rawTok = tokens[i]
    const tok = rawTok.replace(/[«»"().,!?;:]/g, '')
    if (!/^[А-ЯЁ][а-яё]{1,19}$/.test(tok)) continue
    if (NAME_STOPLIST.has(tok)) continue
    const prev = (tokens[i - 1] || '').replace(/[«»"().,!?;:]/g, '')
    if (LOCATION_BEFORE_RE.test(prev)) continue // an address, not a person
    const followedByComma = /,/.test(rawTok)
    const afterLeadWord = /^(?:клиент\p{L}*|лид\p{L}*)$/iu.test(prev) || prev.endsWith(':')
    candidates.push({ tok, followedByComma, afterLeadWord })
  }
  // Strong: a name lead-in ("Анна,", "клиент Иван", "Авито: Иван").
  const strong = candidates.find((c) => c.followedByComma || c.afterLeadWord)
  if (strong) return strong.tok
  // Otherwise the first plausible capitalized non-address, non-stopword token.
  return candidates.length ? candidates[0].tok : null
}

function classifyIntent(text) {
  // sell/rent/buy precedence: explicit sell wins, then rent, then buy.
  if (SELL_RE.test(text)) return 'sell'
  if (RENT_RE.test(text)) return 'rent'
  if (BUY_RE.test(text)) return 'buy'
  return 'unknown'
}

/**
 * Parse a message into a parse_lead payload.
 * Returns:
 *   - null                     → not a lead (let other handlers run);
 *   - { ok:true, ...payload }  → a normalized inbound-lead draft payload.
 */
function parseLeadText(text, opts = {}) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null

  const phone = extractPhone(raw)
  const budget = extractBudget(raw)
  const { rooms, propertyType, negated: negatedFormat } = extractPropertyFormat(raw)
  const hasKeyword = LEAD_KEYWORD_RE.test(raw)
  const intent = classifyIntent(raw)

  // Lead detection: an explicit lead keyword, OR a phone together with at least
  // one structured property field (budget/rooms/intent). Conservative so we
  // never hijack tasks or plain chatter.
  const structured = budget != null || rooms != null || propertyType != null || intent !== 'unknown'
  const isLead = hasKeyword || (phone != null && structured)
  if (!isLead) return null

  const fullName = guessLeadName(raw)
  const area = extractArea(raw)

  const missingFields = []
  if (!fullName) missingFields.push('fullName')
  if (!phone) missingFields.push('phone')

  let confidence = hasKeyword && (phone != null || budget != null) ? 'high' : 'medium'
  // PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — a contradiction/negation around a key field
  // (an explicitly negated format) lowers confidence: high→medium, medium→low. The positive
  // format was already dropped above, so we never surface a negated value.
  if (negatedFormat) confidence = confidence === 'high' ? 'medium' : 'low'

  return {
    ok: true,
    intentType: 'parse_lead',
    fullName,
    phone,
    intent,
    intentLabel: INTENT_LABEL[intent],
    budget,
    budgetLabel: formatBudget(budget),
    propertyType,
    rooms,
    area,
    negatedFormat,
    notes: raw.slice(0, 500), // source preserved for the CRM lead notes
    rawText: raw.slice(0, 500), // kept for audit
    missingFields,
    confidence,
  }
}

module.exports = {
  parseLeadText,
  // exported for tests
  extractPhone,
  extractBudget,
  extractPropertyFormat,
  extractArea,
  extractNegatedFormatLabels,
  guessLeadName,
  classifyIntent,
  formatBudget,
}
