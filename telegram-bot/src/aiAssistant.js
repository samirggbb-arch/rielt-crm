'use strict'

// TELEGRAM-AI-ASSISTANT-MVP-1 — ADDITIVE assistant intent for natural-language realtor questions
// ("что сегодня делать?", "кого я теряю?", "что по клиенту Алина?", "что ответить клиенту: …").
// PURE module: detection + deterministic rendering over EXISTING bot read endpoints (today /
// clients context). It makes NO direct LLM call and writes NOTHING to the CRM.
//
// IMPORTANT (no fake AI label): full AI answers (reply-coach, AI-reasoned priorities) need a backend
// assistant AI route that does NOT exist yet. Until then this layer is DETERMINISTIC and labelled
// "📋 Ассистент" (NOT "🧠 AI-ассистент"), and reply-coach honestly reports it is not connected yet.

const { stemName } = require('./textToClientUpdate') // reuse the existing case-stripping for client search

// ── Intent detection ────────────────────────────────────────────────────────────────────
// NOTE: JS `\b` is ASCII-only and does NOT work around Cyrillic — these patterns use plain
// substring structure with `[^?]*` spans instead of word boundaries.
const REPLY_COACH_RE =
  /(?:что|как)\s+(?:ответить|написать|отвечать|отвеч\p{L}*)|(?:что|как)[^?]*(?:ответ\p{L}*|написа\p{L}*)[^?]*(?:клиент\p{L}*|ему|ей)|как\s+(?:дожать|вернуть|убедить)[^?]*клиент\p{L}*/iu
const CLIENT_STATUS_RE =
  /(?:что|кратко|инфо|информац\p{L}*|статус|расскажи)[^?]*по\s+(?:клиент\p{L}*\s+)?[А-ЯЁ]\p{L}+|что\s+известно\s+по\s+[А-ЯЁ]\p{L}+/iu
const RISK_RE =
  /(?:кого|каких)[^?]*тер\p{L}*|ком(?:у|ого)[^?]*(?:давно|не\s+пис\p{L}*|написать|вернуть|срочно)|каких\s+клиент\p{L}*[^?]*(?:вернуть|срочно|реактив\p{L}*)|кого\s+(?:надо|нужно)\s+вернуть/iu
const DAILY_RE =
  /(?:что|чем)[^?]*сегодня[^?]*(?:дел\p{L}*|занят\p{L}*|начать)|с\s+чего\s+начать|как(?:ие|ой)[^?]*(?:задач\p{L}*|дел\p{L}*)[^?]*(?:важн\p{L}*|приоритет\p{L}*|перв\p{L}*|сегодня)|приоритет\p{L}*[^?]*(?:сегодня|день)/iu

/**
 * Classify a realtor question into an assistant sub-intent. Order matters: reply-coach and
 * client-status are checked before risk/daily (they are more specific). Returns { kind } or null.
 *   kind ∈ 'reply_coach' | 'client_status' | 'risk' | 'daily'
 */
function parseAssistantQuestion(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null
  if (REPLY_COACH_RE.test(raw)) return { kind: 'reply_coach' }
  if (CLIENT_STATUS_RE.test(raw)) {
    const clientQuery = guessAssistantClientQuery(raw)
    return { kind: 'client_status', clientQuery, clientStem: clientQuery ? stemName(clientQuery) : null }
  }
  if (RISK_RE.test(raw)) return { kind: 'risk' }
  if (DAILY_RE.test(raw)) return { kind: 'daily' }
  return null
}

const NAME_STOPLIST = new Set(['Что', 'Кратко', 'Инфо', 'Статус', 'Расскажи', 'Клиент', 'Клиенту', 'Клиента', 'По', 'Известно'])

/** Best-effort client-name token from a client-status question (raw, possibly inflected). */
function guessAssistantClientQuery(text) {
  for (const raw of String(text || '').split(/\s+/)) {
    const tok = raw.replace(/[«»"().,!?;:]/g, '')
    if (/^[А-ЯЁ][а-яё]{2,24}$/.test(tok) && !NAME_STOPLIST.has(tok)) return tok
  }
  return null
}

// ── Deterministic rendering (NON-AI label) ──────────────────────────────────────────────
const ASSIST_LABEL = '📋 <b>Ассистент</b>'
const ASSIST_SUBTITLE = '<i>сводка по данным CRM (без ИИ)</i>'

const AI_LABEL = '🧠 <b>AI-ассистент</b>' // ONLY for a real AI answer from the backend assistant route

const ASSIST_COPY = {
  // Out of Comisio Coins for the paid AI answer.
  insufficientCredits: '🪙 Недостаточно Comisio Coins для AI-ассистента. Пополните баланс и попробуйте снова.',
  // reply-coach has no deterministic fallback → honest message when the AI is unavailable.
  replyCoachUnavailable: '⚠️ Не удалось получить ответ ассистента. Попробуйте позже.',
  contextUnavailable:
    `${ASSIST_LABEL}\n\nНе удалось загрузить данные CRM. Попробуйте позже или откройте Comisio.`,
  needClientName: 'Уточните клиента, например: «Что по клиенту Алина?».',
  clientNotFound: (q) => `Не нашёл клиента «${q}». Уточните имя или добавьте лида/клиента: /lead`,
  chooseClient: (q, names) => `Нашёл несколько клиентов по «${q}»: ${names.join(', ')}. Уточните, по кому показать.`,
}

function trimStr(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

function deal(d) {
  const who = d.clientName || d.dealTitle || 'Клиент'
  const days = d.daysSinceUpdate != null ? ` · ${d.daysSinceUpdate} дн без движения` : ''
  return `${who}${days}`
}
function taskLine(t) {
  const over = t.daysOverdue ? ` · просрочена на ${t.daysOverdue} дн` : ''
  return `${t.title || 'Задача'}${over}`
}

/** Daily-priorities summary from the /bot/today dashboard. */
function renderDailyCard(today) {
  const t = today || {}
  const overdue = Array.isArray(t.overdueTasks) ? t.overdueTasks : []
  const stale = [...(t.staleDeals || []), ...(t.stuckDeals || [])]
  const tasksToday = Array.isArray(t.tasksToday) ? t.tasksToday : []
  const showings = Array.isArray(t.showingsToday) ? t.showingsToday : []
  if (!overdue.length && !stale.length && !tasksToday.length && !showings.length) {
    return `${ASSIST_LABEL}\n${ASSIST_SUBTITLE}\n\nНа сегодня по данным CRM всё спокойно: просроченных задач и клиентов без движения нет.`
  }
  const lines = [ASSIST_LABEL, ASSIST_SUBTITLE, '']
  if (overdue.length) {
    lines.push('Просроченные задачи:')
    overdue.slice(0, 5).forEach((x, i) => lines.push(`${i + 1}. ${taskLine(x)}`))
    lines.push('')
  }
  if (stale.length) {
    lines.push('Клиенты без следующего шага:')
    stale.slice(0, 5).forEach((x, i) => lines.push(`${i + 1}. ${deal(x)}`))
    lines.push('')
  }
  if (showings.length) lines.push(`Показы сегодня: ${showings.length}`)
  if (tasksToday.length) lines.push(`Задачи на сегодня: ${tasksToday.length}`)
  lines.push('', 'Рекомендация:', 'Начните с просроченных задач и клиентов без следующего шага.')
  return lines.join('\n')
}

/** Risk / lost-leads summary from the /bot/today dashboard. */
function renderRiskCard(today) {
  const t = today || {}
  const stale = [...(t.staleDeals || []), ...(t.stuckDeals || [])]
  const overdue = Array.isArray(t.overdueTasks) ? t.overdueTasks : []
  if (!stale.length && !overdue.length) {
    return `${ASSIST_LABEL}\n${ASSIST_SUBTITLE}\n\nКлиентов без движения и просроченных задач сейчас не вижу — рисков по данным CRM нет.`
  }
  const lines = [ASSIST_LABEL, ASSIST_SUBTITLE, '', 'Похоже, вы рискуете потерять без следующего контакта:']
  if (stale.length) stale.slice(0, 5).forEach((x, i) => lines.push(`${i + 1}. ${deal(x)}`))
  else overdue.slice(0, 5).forEach((x, i) => lines.push(`${i + 1}. ${taskLine(x)}`))
  lines.push('', 'Что сделать:', '— написать короткое сообщение', '— поставить задачу на повторный контакт')
  return lines.join('\n')
}

/** Client-status summary from /bot/clients/:id/context (real fields only — never invented). */
function renderClientStatusCard(name, ctx) {
  const c = ctx || {}
  const lines = [ASSIST_LABEL, ASSIST_SUBTITLE, '', `Кратко по ${name}:`]
  const dealLabel = c.dealType === 'rent' ? 'аренда' : c.dealType === 'sale' ? 'покупка' : null
  if (c.budget != null) lines.push(`— бюджет: ${c.budget}`)
  if (dealLabel) lines.push(`— интерес: ${dealLabel}`)
  if (c.status) lines.push(`— статус: ${c.status}`)
  if (c.request) lines.push(`— запрос: ${c.request}`)
  if (c.notesSummary) lines.push(`— заметки: ${c.notesSummary}`)
  const hasDetail = c.budget != null || dealLabel || c.status || c.request || c.notesSummary
  if (!hasDetail) lines.push('— подробностей в CRM пока нет')
  lines.push('', 'Рекомендация:', hasDetail ? 'Свяжитесь с клиентом и уточните недостающие детали запроса.' : 'Заполните карточку клиента, чтобы вести его системно.')
  return lines.join('\n')
}

// ── Real AI answer rendering (🧠 AI-ассистент) — used ONLY on a successful backend AI call ───────
function hasAssistantContent(a) {
  const x = a || {}
  const sm = x.suggestedMessages || {}
  return !!(
    trimStr(x.summary) ||
    (Array.isArray(x.priorities) && x.priorities.length) ||
    (Array.isArray(x.risks) && x.risks.length) ||
    (Array.isArray(x.nextActions) && x.nextActions.length) ||
    trimStr(x.recommendation) ||
    trimStr(sm.soft) || trimStr(sm.sales) || trimStr(sm.short)
  )
}

/** Render a real AI assistant answer. Returns '' when the answer has no usable content (caller then
 *  falls back honestly — never shows an empty 🧠 card). */
function renderAssistantAnswer(answer) {
  const a = answer || {}
  if (!hasAssistantContent(a)) return ''
  const lines = [AI_LABEL, '']
  if (trimStr(a.summary)) lines.push(a.summary.trim(), '')
  if (Array.isArray(a.priorities) && a.priorities.length) {
    lines.push('Приоритеты:')
    a.priorities.forEach((p, i) => lines.push(`${i + 1}. ${p}`))
    lines.push('')
  }
  if (Array.isArray(a.risks) && a.risks.length) {
    lines.push('Риски:')
    a.risks.forEach((r, i) => lines.push(`${i + 1}. ${r}`))
    lines.push('')
  }
  const sm = a.suggestedMessages || {}
  if (trimStr(sm.soft)) lines.push('Мягкий вариант:', sm.soft.trim(), '')
  if (trimStr(sm.sales)) lines.push('Более продающий:', sm.sales.trim(), '')
  if (trimStr(sm.short)) lines.push('Короткий:', sm.short.trim(), '')
  if (Array.isArray(a.nextActions) && a.nextActions.length) {
    lines.push('Что сделать:')
    a.nextActions.forEach((n) => lines.push(`— ${n}`))
    lines.push('')
  }
  if (trimStr(a.recommendation)) lines.push('Рекомендация:', a.recommendation.trim())
  return lines.join('\n').trim()
}

module.exports = {
  parseAssistantQuestion,
  guessAssistantClientQuery,
  renderDailyCard,
  renderRiskCard,
  renderClientStatusCard,
  renderAssistantAnswer,
  hasAssistantContent,
  ASSIST_LABEL,
  AI_LABEL,
  ASSIST_COPY,
}
