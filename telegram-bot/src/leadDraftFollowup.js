'use strict'

// LOW-CONFIDENCE-LEAD-FOLLOWUP-UX-1 — deterministic patching of an ACTIVE low-confidence AI lead
// draft when the user sends missing details (phone / exact name / district / rent term / budget /
// format) instead of starting a new flow. PURE module: no network/provider/env/secrets, NO AI call.
// It reuses the existing textToLead extractors; bot.js owns the draft store and re-renders the card.

const { extractPhone, extractBudget, extractPropertyFormat, extractArea, formatBudget, guessLeadName } = require('./textToLead')

// "на 11 месяцев" / "11 мес" / "на год" → months. null if absent.
function extractRentTermMonths(text) {
  const s = String(text || '')
  const m = s.match(/(?<![\p{L}\p{N}])(\d{1,2})\s*(?:месяц\p{L}*|мес\.?)(?![\p{L}])/iu)
  if (m) return parseInt(m[1], 10)
  if (/(?<![\p{L}])на\s+год(?![\p{L}])/iu.test(s)) return 12
  if (/(?<![\p{L}])полгода(?![\p{L}])/iu.test(s)) return 6
  return null
}

// A name-only / "зовут X" follow-up. Reuses guessLeadName (which already excludes addresses after
// район/на/ул and source/verb stopwords) so "район центр" / "+7…" / "на 11 месяцев" yield no name.
function extractFollowupName(text) {
  return guessLeadName(String(text || '')) || null
}

/** Extract any lead fields present in a follow-up message. Only non-null keys are returned set. */
function extractFollowupFields(text) {
  const raw = String(text || '')
  const phone = extractPhone(raw)
  const budget = extractBudget(raw)
  const fmt = extractPropertyFormat(raw) // { rooms, propertyType, negated }
  const location = extractArea(raw)
  const termMonths = extractRentTermMonths(raw)
  const fullName = extractFollowupName(raw)
  return {
    phone: phone || null,
    fullName: fullName || null,
    location: location || null,
    termMonths: termMonths != null ? termMonths : null,
    budget: budget != null ? budget : null,
    // a positively-stated format only (ignore negated "не студию")
    rooms: !fmt.negated && fmt.propertyType ? fmt.rooms : null,
    propertyType: !fmt.negated && fmt.propertyType ? fmt.propertyType : null,
  }
}

function hasAnyFollowupField(f) {
  return !!(f && (f.phone || f.fullName || f.location || f.termMonths != null || f.budget != null || f.propertyType))
}

/**
 * Patch a low-confidence lead payload (the canonical /parsed-leads shape stored in aiLeadStates)
 * with extracted follow-up fields. Returns a NEW payload; marks patched fields confirmed (so the
 * card drops the tentative "возможно"). Never writes to the CRM.
 */
function applyFollowupToPayload(payload, fields) {
  const p = { ...(payload || {}) }
  const confirmed = { ...(p._confirmed || {}) }
  if (fields.phone) { p.phone = fields.phone; confirmed.phone = true }
  if (fields.fullName) { p.name = fields.fullName; confirmed.name = true } // exact name → no "возможно"
  if (fields.location) { p.district = fields.location; confirmed.location = true }
  if (fields.budget != null) { p.budget_max = fields.budget; p.budgetRaw = formatBudget(fields.budget); confirmed.budget = true }
  if (fields.propertyType) { p.rooms = fields.rooms != null ? fields.rooms : p.rooms; p.propertyType = fields.propertyType; confirmed.format = true }
  if (fields.termMonths != null) {
    p.rentTermMonths = fields.termMonths
    // persist the term into notes/comment so it isn't lost on save (/parsed-leads has no term field)
    const note = `Срок аренды: ${fields.termMonths} мес`
    p.comment = p.comment ? `${p.comment}; ${note}` : note
  }
  p._confirmed = confirmed
  // AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — preserve the AI origin; mark manually completed
  // so the card stays "🧠 ИИ-анализ заявки · дополнено вручную" (never downgraded to ⚡).
  p.parserSource = 'ai'
  p.manuallyCompleted = true
  p.originalSource = p.originalSource || 'ai_low_confidence'
  return p
}

/** Remaining important fields still missing on the (patched) draft. */
function computeFollowupMissing(payload) {
  const p = payload || {}
  const c = p._confirmed || {}
  const rent = p.dealType === 'rent'
  const missing = []
  if (!p.phone) missing.push('телефон')
  if (!p.name || !c.name) missing.push('точное имя') // tentative AI name stays "missing" until confirmed
  if (!p.district) missing.push('район')
  if (rent && p.rentTermMonths == null) missing.push('срок аренды')
  return missing
}

function fmtLabel(p) {
  if (p.propertyType) return p.propertyType
  if (p.rooms != null) return p.rooms === 0 ? 'студия' : `${p.rooms}-комн`
  return null
}

/**
 * Re-render the (patched) low-confidence AI lead draft. Keeps the 🧠 AI origin (never downgrades to
 * ⚡), marks "· дополнено вручную", shows confirmed fields without "возможно", and preserves the
 * original AI source + a "средняя" confidence note. AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1.
 */
function renderFollowupCard(payload) {
  const p = payload || {}
  const c = p._confirmed || {}
  const rent = p.dealType === 'rent'
  const lines = ['🧠 <b>ИИ-анализ заявки</b> · дополнено вручную', '']
  lines.push(`Клиент: ${p.name ? (c.name ? p.name : `возможно ${p.name}`) : 'не указан'}`)
  lines.push(`Телефон: ${p.phone || 'не указан'}`)
  if (p.dealType) lines.push(`Тип: ${rent ? 'арендатор' : 'покупатель'}`)
  lines.push(`Запрос: ${rent ? 'снять' : 'купить'} ${p.property || 'квартиру'}`)
  const fmt = fmtLabel(p)
  if (fmt) lines.push(`Формат: ${c.format ? fmt : `возможно ${fmt}`}`)
  if (p.budget_max != null || p.budgetRaw) lines.push(`Бюджет: ${c.budget ? '' : 'возможно '}${p.budgetRaw || formatBudget(p.budget_max)}`)
  lines.push(`Локация: ${p.district || 'не указана'}`)
  if (p.rentTermMonths != null) lines.push(`Срок аренды: ${p.rentTermMonths} мес`)
  lines.push('Источник: ИИ-разбор кривого сообщения + ручное уточнение')
  lines.push('Уверенность: средняя — часть данных уточнена вручную')
  const missing = computeFollowupMissing(p)
  if (missing.length) {
    lines.push('', 'Не хватает:')
    for (const m of missing) lines.push(`— ${m}`)
  }
  return lines.join('\n')
}

/** Short follow-up prompt for the remaining fields (or a ready note when complete). */
function followupMissingPrompt(payload) {
  const missing = computeFollowupMissing(payload)
  if (!missing.length) return 'Проверьте и подтвердите создание лида.'
  return `Осталось уточнить: ${missing.join(', ')}.`
}

module.exports = {
  extractRentTermMonths,
  extractFollowupName,
  extractFollowupFields,
  hasAnyFollowupField,
  applyFollowupToPayload,
  computeFollowupMissing,
  renderFollowupCard,
  followupMissingPrompt,
}
