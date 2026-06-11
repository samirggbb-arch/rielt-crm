'use strict'

// TELEGRAM-CREATE-SHOWING-1 — DETERMINISTIC (rules-based) parser that turns a
// free-text Telegram message into a `create_showing` draft payload. NO provider /
// NO LLM / NO tokens / NO ledger — pure string logic, fully unit-testable. Mirrors
// textToTask.js / textToLead.js / textToNote.js conventions.
//
// Conservative on purpose: it only treats a message as a showing when there is an
// explicit showing NOUN trigger ("показ" / "просмотр" / "смотрины"). The verb
// "показать" is intentionally NOT a trigger, so "показать подборку" stays a task.
// It returns null otherwise, so it never hijacks task / lead / note flows.
//
// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic, so word
// boundaries use Unicode lookarounds `(?<![\p{L}])` / `(?![\p{L}])` with `u`.

const SHOWING_TRIGGER_RE = /(?<![\p{L}])(?:показ(?:ы|а)?|просмотр\p{L}*|смотрин\p{L}*)(?![\p{L}])/iu

const DATE_TODAY_RE = /(?<![\p{L}])сегодня(?![\p{L}])/iu
const DATE_TOMORROW_RE = /(?<![\p{L}])завтра(?![\p{L}])/iu
const DATE_AFTER_RE = /(?<![\p{L}])послезавтра(?![\p{L}])/iu

// Weekday stems → ISO weekday (1=Mon … 7=Sun). Matches "в пятницу", "на пятницу".
const WEEKDAYS = [
  { re: /(?<![\p{L}])понедельник\p{L}*/iu, dow: 1 },
  { re: /(?<![\p{L}])вторник\p{L}*/iu, dow: 2 },
  { re: /(?<![\p{L}])сред[ауы]\p{L}*/iu, dow: 3 },
  { re: /(?<![\p{L}])четверг\p{L}*/iu, dow: 4 },
  { re: /(?<![\p{L}])пятниц[ауы]\p{L}*/iu, dow: 5 },
  { re: /(?<![\p{L}])суббот[ауы]\p{L}*/iu, dow: 6 },
  { re: /(?<![\p{L}])воскресень\p{L}*/iu, dow: 7 },
]
const WEEKDAY_LABEL = { 1: 'понедельник', 2: 'вторник', 3: 'среда', 4: 'четверг', 5: 'пятница', 6: 'суббота', 7: 'воскресенье' }

// "15:00" / "14.30" (with or without "в"); and "в 18" / "к 12".
const TIME_HM_RE = /(?<![\p{N}])(\d{1,2})[:.](\d{2})(?![\p{N}])/u
const TIME_H_RE = /(?<![\p{L}\p{N}])(?:в|к)\s*(\d{1,2})(?![\p{N}:.\p{L}])/iu

// Location prepositions/nouns — a capitalized word after these is an ADDRESS, not a name.
const LOCATION_BEFORE_RE =
  /^(?:на|по|в|во|улиц\p{L}*|ул\.?|кварти\p{L}*|кв\.?|дом\p{L}*|проспект\p{L}*|пр-?т|переул\p{L}*|пер\.?|шоссе|бульвар\p{L}*|мкр\p{L}*|жк|объект\p{L}*)$/iu

// Capitalized tokens that are not client names (showing/property context words).
const NAME_STOPLIST = new Set(['ЖК', 'Жк', 'Показ', 'Просмотр', 'Объект', 'Клиент', 'Квартира'])

function pad2(n) {
  return String(n).padStart(2, '0')
}

function computeDate(kind, now) {
  const base = new Date(now)
  base.setHours(0, 0, 0, 0)
  if (kind === 'tomorrow') base.setDate(base.getDate() + 1)
  else if (kind === 'after') base.setDate(base.getDate() + 2)
  return base
}

function computeWeekday(dow, now) {
  const base = new Date(now)
  base.setHours(0, 0, 0, 0)
  const cur = base.getDay() === 0 ? 7 : base.getDay() // JS Sun=0 → 7
  let add = (dow - cur + 7) % 7
  if (add === 0) add = 7 // strictly future same-weekday
  base.setDate(base.getDate() + add)
  return base
}

/** Best-effort client-name guess (Cyrillic given name), excluding addresses/stopwords. */
function guessClientQuery(text) {
  const tokens = text.split(/\s+/)
  const candidates = []
  for (let i = 0; i < tokens.length; i++) {
    const rawTok = tokens[i]
    const tok = rawTok.replace(/[«»"().,!?;:]/g, '')
    if (!/^[А-ЯЁ][а-яё]{1,19}$/.test(tok)) continue
    if (NAME_STOPLIST.has(tok)) continue
    const prev = (tokens[i - 1] || '').replace(/[«»"().,!?;:]/g, '')
    if (LOCATION_BEFORE_RE.test(prev)) continue // an address, not a person
    const afterClientWord = /^(?:клиент\p{L}*|показ\p{L}*|просмотр\p{L}*|назнач\p{L}*|запланир\p{L}*)$/iu.test(prev) || prev.endsWith(':')
    const followedByComma = /,/.test(rawTok)
    candidates.push({ tok, afterClientWord, followedByComma })
  }
  const strong = candidates.find((c) => c.afterClientWord || c.followedByComma)
  if (strong) return strong.tok
  return candidates.length ? candidates[0].tok : null
}

/** Best-effort property/address phrase ("на объекте X", "объект X", "квартира на X", "ЖК X", "на <Cap>"). */
function guessPropertyQuery(text) {
  const m = text.match(
    /(?<![\p{L}])(?:на\s+объекте|объект\p{L}*|жк|кварти\p{L}*\s+на|на\s+улиц\p{L}*|на\s+ул\.?)\s+[^,.;!?]+/iu,
  )
  if (m) return m[0].replace(/(?<![\p{L}])(?:на\s+объекте|объекте?|жк|кварти\p{L}*\s+на|на)(?![\p{L}])/giu, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 80) || null
  // Fallback: "на <Capitalized>" (a street/address) not consumed by date words.
  const m2 = text.match(/(?<![\p{L}])на\s+([А-ЯЁ][^,.;!?]*)/u)
  return m2 ? m2[1].trim().slice(0, 80) : null
}

/**
 * Parse a message into a create_showing payload.
 * Returns:
 *   - null                       → not a showing intent (let other handlers run);
 *   - { intent:'create_showing', ... } → a normalized showing draft payload.
 */
function parseShowingText(text, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date()
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null
  if (!SHOWING_TRIGGER_RE.test(raw)) return null

  // Date.
  let dateKind = null
  let dow = null
  if (DATE_AFTER_RE.test(raw)) dateKind = 'after'
  else if (DATE_TOMORROW_RE.test(raw)) dateKind = 'tomorrow'
  else if (DATE_TODAY_RE.test(raw)) dateKind = 'today'
  else {
    const wd = WEEKDAYS.find((w) => w.re.test(raw))
    if (wd) dow = wd.dow
  }

  // Time.
  let hours = null
  let minutes = 0
  const hm = raw.match(TIME_HM_RE)
  if (hm) {
    hours = Math.min(23, parseInt(hm[1], 10))
    minutes = Math.min(59, parseInt(hm[2], 10))
  } else {
    const h = raw.match(TIME_H_RE)
    if (h) hours = Math.min(23, parseInt(h[1], 10))
  }

  const hasDate = dateKind != null || dow != null
  const hasTime = hours != null
  const timeText = hasTime ? `${pad2(hours)}:${pad2(minutes)}` : null
  const dateText =
    dateKind === 'after' ? 'послезавтра'
      : dateKind === 'tomorrow' ? 'завтра'
        : dateKind === 'today' ? 'сегодня'
          : dow != null ? WEEKDAY_LABEL[dow]
            : null

  let dueAt = null
  if (hasDate && hasTime) {
    const d = dow != null ? computeWeekday(dow, now) : computeDate(dateKind, now)
    d.setHours(hours, minutes, 0, 0)
    dueAt = d.toISOString()
  }

  const clientQuery = guessClientQuery(raw)
  const propertyQuery = guessPropertyQuery(raw)

  const missingFields = []
  if (!hasDate) missingFields.push('date')
  if (!hasTime) missingFields.push('time')
  if (!clientQuery) missingFields.push('client')

  const confidence = dueAt && clientQuery ? 0.9 : 0.6

  return {
    intent: 'create_showing',
    clientQuery,
    propertyQuery,
    dueAt,
    dateText,
    timeText,
    comment: propertyQuery ? `Объект: ${propertyQuery}` : null,
    rawText: raw.slice(0, 500),
    missingFields,
    confidence,
  }
}

module.exports = {
  parseShowingText,
  // exported for tests
  guessClientQuery,
  guessPropertyQuery,
}
