'use strict'

// TELEGRAM-TEXT-TO-TASK-1 — DETERMINISTIC (rules-based) parser that turns a
// Telegram text message into a create_task draft payload. NO provider / NO LLM /
// NO tokens — pure string logic, fully unit-testable.
//
// Conservative on purpose: it only matches a message as a task when there is an
// explicit task trigger, OR an action verb together with a date/time — and it
// backs off (returns null) when the message looks like a lead, so it never
// hijacks the existing free-text lead flow.

// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic, so all word
// boundaries below use Unicode lookarounds `(?<![\p{L}])` / `(?![\p{L}])` with
// the `u` flag.
const TRIGGER_RE = /(?<![\p{L}])(?:напомни(?:ть)?|поставь\s+задачу|постав(?:ь|ить)\s+задачу|созда(?:й|ть)\s+задачу|нов(?:ая|ую)\s+задач\p{L}*|задач[ауи])(?![\p{L}])/iu
const TRIGGER_PREFIX_RE = /^(?:созда(?:й|ть)\s+задачу|поставь\s+задачу|задача)\s*:?\s*/iu
const ACTION_VERB_RE = /(?<![\p{L}])(?:позвони(?:ть)?|перезвони(?:ть)?|набери(?:те)?|написа(?:ть)?|отправ(?:ить|ь|ьте)?|связа(?:ться)?|встрети(?:ться)?|подготов(?:ить|ь)?|показа(?:ть)?|съезди(?:ть)?|заехать)(?![\p{L}])/iu

const DATE_TODAY_RE = /(?<![\p{L}])сегодня(?![\p{L}])/iu
const DATE_TOMORROW_RE = /(?<![\p{L}])завтра(?![\p{L}])/iu
const DATE_AFTER_RE = /(?<![\p{L}])послезавтра(?![\p{L}])/iu
const TIME_RE = /(?<![\p{L}\p{N}])(?:в|к)\s*(\d{1,2})(?:[:.](\d{2}))?(?![\p{N}])/iu

// Signals that the message is probably a LEAD (budget/area/rooms), not a task.
const LEAD_SIGNALS_RE = /(бюджет|млн|тыс|руб|₽|снять|аренд|комнат|ипотек)/iu

// PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — STRONG lead-dominant signals. When present, a
// reminder/task trigger ("напомни", "потом …") is a SUGGESTED next action, not the primary
// intent: lead intent wins. The task parser backs off so the inbound-lead owner (or, when the
// lead is too messy to parse deterministically, the AI lead_parse fallback) handles it.
//   1) an explicit "add to base / as buyer/client/lead / разбери как лида / потенциальный
//      покупатель" phrase, OR
//   2) a phone together with a buy/rent intent or a budget (a fully-specified client capture).
const STRONG_LEAD_RE =
  /(?<![\p{L}])(?:внес\p{L}*\s+в\s+базу|добав\p{L}*(?:\s+\p{L}+){0,3}\s+в\s+базу|потенциальн\p{L}*\s+(?:покупател\p{L}*|клиент\p{L}*)|разбер\p{L}*\s+как\s+лид\p{L}*|как\s+(?:потенциальн\p{L}*\s+)?(?:покупател\p{L}*|клиент\p{L}*|лид\p{L}*))/iu
const LEAD_DOMINANT_PHONE_RE = /(?:\+7|\b8|\b7)[\s\-()]*\d{3}[\s\-()]*\d{3}[\s\-()]*\d{2}[\s\-()]*\d{2}(?!\d)/
const LEAD_BUY_RENT_RE = /(?<![\p{L}])(?:купить|куплю|покупател\p{L}*|приобрес\p{L}*|ипотек\p{L}*|снять|сним(?:ет|у|ает)|аренд\p{L}*)(?![\p{L}])/iu
const LEAD_BUDGET_RE = /(?<![\p{L}])бюджет\p{L}*|(?<![\p{L}\p{N}])\d[\d\s.,]*\s*(?:млрд|млн|тысяч\p{L}*|тыс\.?|₽|руб\p{L}*)/iu

/** True when the message is primarily a lead/client capture (not a task). */
function isLeadDominant(text) {
  const s = String(text || '')
  if (STRONG_LEAD_RE.test(s)) return true
  if (LEAD_DOMINANT_PHONE_RE.test(s) && (LEAD_BUY_RENT_RE.test(s) || LEAD_BUDGET_RE.test(s))) return true
  return false
}

// Location prepositions/nouns — a capitalized word after these is an ADDRESS,
// not a client name (so we don't mistake a street for a person).
const LOCATION_BEFORE_RE = /^(?:на|по|в|во|улиц\p{L}*|ул\.?|кварти\p{L}*|кв\.?|дом\p{L}*|проспект\p{L}*|пр-?т|переул\p{L}*|пер\.?|шоссе|бульвар\p{L}*|мкр\p{L}*|жк)$/iu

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

/** Best-effort, conservative client-name guess (Cyrillic given name). */
function guessClientName(text) {
  const tokens = text.split(/\s+/)
  const caps = []
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i].replace(/[«»"().,!?;:]/g, '')
    if (!/^[А-ЯЁ][а-яё]{1,19}$/.test(tok)) continue
    const prev = (tokens[i - 1] || '').replace(/[«»"().,!?;:]/g, '')
    const afterLocation = LOCATION_BEFORE_RE.test(prev)
    const afterVerb = ACTION_VERB_RE.test(prev) || /^(?:клиент\w*|с|со)$/i.test(prev)
    caps.push({ tok, afterLocation, afterVerb })
  }
  // 1) Strong: a capitalized word right after a verb / "клиенту" / "с".
  const strong = caps.find((c) => c.afterVerb && !c.afterLocation)
  if (strong) return strong.tok
  // 2) Otherwise the first capitalized word that is NOT an address.
  const fallback = caps.find((c) => !c.afterLocation)
  return fallback ? fallback.tok : null
}

/** Capture a plain (UNLINKED) property/address context hint, if present. */
function guessPropertyHint(text) {
  const m = text.match(/(?<![\p{L}])(?:кварти\p{L}*|объект\p{L}*|дом\p{L}*|адрес\p{L}*)[^,.;!?]*/iu)
  return m ? m[0].trim().slice(0, 120) : null
}

function cleanTitle(text) {
  let t = text.trim()
  t = t.replace(TRIGGER_PREFIX_RE, '')
  t = t.replace(/(?<![\p{L}])напомни(?:ть)?(?![\p{L}])/giu, ' ')
  t = t.replace(/(?<![\p{L}])(?:поставь|постав(?:ь|ить)|созда(?:й|ть))\s+задачу(?![\p{L}])/giu, ' ')
  t = t.replace(/(?<![\p{L}])задач[ауи](?![\p{L}])/giu, ' ')
  t = t.replace(DATE_AFTER_RE, ' ').replace(DATE_TOMORROW_RE, ' ').replace(DATE_TODAY_RE, ' ')
  t = t.replace(TIME_RE, ' ')
  t = t.replace(/\s{2,}/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').trim()
  return t
}

/**
 * Parse a message into a create_task payload.
 * Returns:
 *   - null                           → not a task intent (let other handlers run);
 *   - { needsClarification, message } → task intent detected but unusable;
 *   - { ok:true, ...payload }         → a ready create_task draft payload.
 */
function parseTextToTask(text, opts = {}) {
  const now = opts.now ? new Date(opts.now) : new Date()
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null

  const hasTrigger = TRIGGER_RE.test(raw) || TRIGGER_PREFIX_RE.test(raw)
  const hasVerb = ACTION_VERB_RE.test(raw)
  const dateKind = DATE_AFTER_RE.test(raw) ? 'after' : DATE_TOMORROW_RE.test(raw) ? 'tomorrow' : DATE_TODAY_RE.test(raw) ? 'today' : null
  const timeMatch = raw.match(TIME_RE)
  const hasTime = !!timeMatch

  const matched = hasTrigger || (hasVerb && (dateKind || hasTime))
  if (!matched) return null

  // PARSER-CONFIDENCE-AND-INTENT-PRECEDENCE-1 — lead precedence wins even over an explicit task
  // trigger: a message dominated by lead/client signals is primarily a LEAD, and the reminder
  // part is a suggested next action. Back off so the lead owner / AI lead_parse handles it.
  if (isLeadDominant(raw)) return null

  // Lead-hijack guard: only for the weaker verb+date path (no explicit trigger).
  if (!hasTrigger) {
    const wordCount = raw.split(/\s+/).length
    if (LEAD_SIGNALS_RE.test(raw) || wordCount > 16) return null
  }

  const title = cleanTitle(raw)
  if (!title || title.length < 2) {
    return {
      needsClarification: true,
      message:
        'Не разобрал текст задачи. Пример: «завтра в 12 позвонить Анне» или «напомни сегодня в 18 отправить подборку».',
    }
  }

  // Build dueAt only when BOTH date and time are known.
  let dueAt = null
  let timeLabel = null
  const missingFields = []
  let hours = null
  let minutes = 0
  if (hasTime) {
    hours = Math.min(23, parseInt(timeMatch[1], 10))
    minutes = timeMatch[2] ? Math.min(59, parseInt(timeMatch[2], 10)) : 0
    timeLabel = `${pad2(hours)}:${pad2(minutes)}`
  } else {
    missingFields.push('time')
  }
  const dateLabel = dateKind === 'after' ? 'послезавтра' : dateKind === 'tomorrow' ? 'завтра' : dateKind === 'today' ? 'сегодня' : null
  if (!dateKind) missingFields.push('date')

  if (dateKind && hasTime) {
    const d = computeDate(dateKind, now)
    d.setHours(hours, minutes, 0, 0)
    dueAt = d.toISOString()
  }

  return {
    ok: true,
    intentType: 'create_task',
    title: title.slice(0, 200),
    dueAt,
    dateKind,
    dateLabel,
    timeLabel,
    clientNameGuess: guessClientName(raw),
    propertyHint: guessPropertyHint(raw),
    missingFields,
    confidence: hasTrigger ? 'high' : 'medium',
    rawText: raw.slice(0, 500), // kept for audit; NOT broadly shown in previews
  }
}

module.exports = {
  parseTextToTask,
  // exported for tests
  guessClientName,
  cleanTitle,
  isLeadDominant,
}
