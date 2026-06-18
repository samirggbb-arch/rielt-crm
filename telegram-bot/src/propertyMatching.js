'use strict'

// PROPERTY-MATCHING-FOR-CLIENT-1 — ADDITIVE module: detect a "find suitable properties for a
// client" request, resolve the target client, and (when property data is available) rank the best
// matches with reasons. PURE: no network/provider/env/secrets — bot.js injects the real `crm` for
// client lookup and decides availability. NO CRM writes anywhere.
//
// Live status: the bot has NO property-list endpoint and NO client-preference endpoint
// (`/telegram/bot/clients/search` returns only {id, fullName, phoneMasked}). So the live flow
// honestly reports "objects unavailable" — it NEVER fakes matches. The deterministic ranking +
// render engine below is ready (and unit-tested with mock data) for when a bot property/preferences
// read endpoint lands. Deterministic matching → "⚡ Быстрый подбор объектов" (no fake 🧠).

const { stemName } = require('./textToClientUpdate')

// Match-intent triggers: "подбери …", "найди объекты/квартиры/варианты для …",
// "что (можно) предложить …", "какие квартиры/объекты показать …".
const MATCH_TRIGGER_RE =
  /(?<![\p{L}])(?:подбер\p{L}*|подобрать)(?![\p{L}])|(?<![\p{L}])найд\p{L}*(?:\s+\p{L}+){0,2}\s+(?:объект\p{L}*|квартир\p{L}*|вариант\p{L}*|жиль\p{L}*)|что\s+(?:можно\s+)?предлож\p{L}*|как(?:ие|ой|ую)\s+(?:\p{L}+\s+){0,2}?(?:объект\p{L}*|квартир\p{L}*|вариант\p{L}*)\s+(?:\p{L}+\s+){0,3}?(?:показать|предлож\p{L}*)/iu

// Capitalized command/word tokens that are NOT a client name.
const NAME_STOPLIST = new Set([
  'Подбери', 'Подбор', 'Подбора', 'Подобрать', 'Подберите', 'Найди', 'Найти', 'Найдите',
  'Что', 'Какие', 'Какой', 'Какую', 'Покажи', 'Показать', 'Предложить', 'Предложи',
  'Клиент', 'Клиенту', 'Клиента', 'Объект', 'Объекты', 'Квартиру', 'Квартира', 'Квартиры',
  'Вариант', 'Варианты', 'Для', 'Ему', 'Ей',
])

/** Best-effort target client-name token (raw, possibly inflected). */
function guessMatchClientQuery(text) {
  const tokens = String(text || '').split(/\s+/)
  for (const raw of tokens) {
    const tok = raw.replace(/[«»"().,!?;:]/g, '')
    if (!/^[А-ЯЁ][а-яё]{2,24}$/.test(tok)) continue
    if (NAME_STOPLIST.has(tok)) continue
    return tok
  }
  return null
}

/**
 * Parse a property-match request. Returns null (not a match request) or
 * { intentType:'property_match', clientQuery, clientStem }.
 */
function parseMatchIntent(text) {
  const raw = typeof text === 'string' ? text.trim() : ''
  if (!raw || raw.startsWith('/')) return null
  if (!MATCH_TRIGGER_RE.test(raw)) return null
  const clientQuery = guessMatchClientQuery(raw)
  return {
    intentType: 'property_match',
    clientQuery,
    clientStem: clientQuery ? stemName(clientQuery) : null,
    rawText: raw.slice(0, 500),
  }
}

// ── Deterministic ranking engine (used with real data once a bot property endpoint exists) ──

/** Score one property against a client's (possibly partial) preferences. null → excluded. */
function scoreProperty(client, p) {
  const c = client || {}
  const reasons = []
  const risks = []
  let score = 0

  if (c.dealType && p.dealType && c.dealType !== p.dealType) return null // wrong deal type
  if (Array.isArray(c.avoidFormats) && p.propertyType && c.avoidFormats.includes(p.propertyType)) return null // explicitly rejected format

  if (c.budget != null && p.price != null) {
    if (p.price <= c.budget) {
      score += 3
      reasons.push('входит в бюджет')
    } else if (p.price <= Math.round(c.budget * 1.1)) {
      score += 1
      risks.push('немного выше бюджета')
    } else {
      return null // far over budget
    }
  }
  if (c.rooms != null && p.rooms != null && c.rooms === p.rooms) {
    score += 2
    reasons.push(`${p.rooms}-комн как нужно`)
  }
  if (c.district && p.location && new RegExp(c.district.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(p.location)) {
    score += 2
    reasons.push(`локация: ${c.district}`)
  }
  const prefs = Array.isArray(c.prefs) ? c.prefs : []
  const overlap = prefs.filter((x) => Array.isArray(p.features) && p.features.includes(x))
  if (overlap.length) {
    score += overlap.length
    reasons.push(`рядом: ${overlap.join(', ')}`)
  } else if (prefs.length) {
    risks.push('нужно уточнить инфраструктуру рядом')
  }
  if (!reasons.length) reasons.push('базовое соответствие запросу')
  return { property: p, score, reasons, risks }
}

/** Rank properties for a client; returns the top `limit` (default 3) scored matches. */
function rankPropertiesForClient(client, properties, opts = {}) {
  const limit = typeof opts.limit === 'number' && opts.limit > 0 ? opts.limit : 3
  const scored = (Array.isArray(properties) ? properties : [])
    .map((p) => scoreProperty(client, p))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
  return scored.slice(0, Math.min(5, limit))
}

function propertyLine(idx, m) {
  const p = m.property || {}
  const head = [p.propertyType || (p.rooms != null ? `${p.rooms}-комн` : 'объект'), p.location, p.priceLabel || (p.price != null ? `${p.price}` : null)]
    .filter(Boolean)
    .join(', ')
  const lines = [`${idx}. ${p.title || head}`]
  if (p.area != null) lines.push(`   Площадь: ${p.area} м²`)
  lines.push(`   Почему подходит: ${m.reasons.join(', ')}.`)
  if (m.risks.length) lines.push(`   Риск: ${m.risks.join('; ')}.`)
  return lines.join('\n')
}

/**
 * Render the match card. Deterministic → "⚡ Быстрый подбор объектов для X". A "🧠 Подбор объектов"
 * label is used ONLY when a real AI pass produced/explained the matches (opts.aiUsed) — never faked.
 */
function renderMatchCard(clientName, ranked, opts = {}) {
  const name = clientName || 'клиента'
  const label = opts.aiUsed ? `🧠 <b>Подбор объектов для ${name}</b>` : `⚡ <b>Быстрый подбор объектов для ${name}</b>`
  const lines = [label, '']
  if (opts.weakPreferences) lines.push('У клиента мало предпочтений, поэтому подбор предварительный.', '')
  if (!ranked || !ranked.length) {
    lines.push('Подходящих объектов под запрос пока не нашёл.')
    lines.push('Уточните бюджет, район, формат, способ оплаты или срок сделки и повторите подбор.')
    return lines.join('\n')
  }
  lines.push(`Нашёл ${ranked.length} подходящих вариант(ов):`, '')
  ranked.forEach((m, i) => lines.push(propertyLine(i + 1, m), ''))
  lines.push('Рекомендация:', 'Начните с варианта №1 и уточните способ оплаты и срок сделки.')
  if (opts.weakPreferences) lines.push('Что уточнить: бюджет, район, формат, способ оплаты, срок сделки.')
  return lines.join('\n')
}

// ── Honest user-facing copy for the live flow ──────────────────────────────────────────
const MATCH_COPY = {
  needClient: 'Для подбора укажите клиента, например: «Подбери Алине квартиру».',
  notFound: (q) => `Не нашёл клиента «${q}». Уточните имя или добавьте лида/клиента: /lead`,
  chooseClient: (q, names) =>
    `Нашёл несколько клиентов по «${q}»: ${names.join(', ')}.\nУточните, кому подобрать, например: «Подбери ${names[0]} объект».`,
  propertiesUnavailable: (name) =>
    `🔎 Подбор для ${name}\n\nПока не вижу доступных объектов в CRM для подбора.\n` +
    'Добавьте объекты через Telegram («Добавь объект: …») или в CRM, затем повторите подбор.',
}

module.exports = {
  MATCH_TRIGGER_RE,
  parseMatchIntent,
  guessMatchClientQuery,
  scoreProperty,
  rankPropertiesForClient,
  renderMatchCard,
  MATCH_COPY,
}
