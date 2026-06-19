'use strict'

// AI-DRAFT-ENRICHMENT-1 — formats real AI enrichment for an existing lead draft (behind the
// "🧠 Улучшить ИИ" button). PURE module: no network/provider/env/secrets. bot.js builds the compact
// request from the draft payload, POSTs it to the backend /telegram/bot/enrich-lead route (which
// runs the provider + ledgers via lead_parsing), and renders the card returned here. The bot makes
// NO direct LLM call; analysis ONLY — never a CRM write.

const QUALITY_LABEL = { cold: 'холодный', warm: 'тёплый', hot: 'горячий' }
const RISK_LABEL = { low: 'низкий', medium: 'средний', high: 'высокий' }

// AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — distinguishable failure copy. Every failure keeps
// the draft ("черновик сохранён"), never fakes a 🧠 ИИ-рекомендации card.
const ENRICH_COPY = {
  // Provider/backend ran but produced no answer (aiUsed:false / answer:null) → temporary failure.
  unavailable: '⚠️ ИИ-рекомендации временно недоступны. Черновик сохранён, можно создать лида без рекомендаций.',
  // Out of AI coins for the paid analysis.
  insufficientCredits: '🪙 Недостаточно AI-коинов для ИИ-рекомендаций. Черновик сохранён.',
  // Route missing on the server (old build / not deployed).
  notDeployed: '⚠️ ИИ-рекомендации ещё не подключены на сервере staging. Черновик сохранён.',
  // 401/403 — bot auth/access problem.
  accessError: '⚠️ Ошибка доступа к ИИ-рекомендациям. Черновик сохранён.',
  // 5xx / network — server/transport error.
  serverError: '⚠️ Не удалось получить ИИ-рекомендации из-за ошибки сервера. Черновик сохранён.',
  draftGone: 'Черновик не найден или устарел. Отправьте запрос заново.',
}

function trimStr(v) {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/**
 * Build the COMPACT enrichment request from a lead draft payload — only lead fields, never raw CRM
 * data / secrets (the phone is included so the backend can flag it present; the backend prompt does
 * not echo the raw number).
 */
function dealTypeLabel(dt) {
  return dt === 'rent' ? 'Аренда' : dt === 'sale' ? 'Покупка' : null
}
function roomsToFormat(rooms) {
  if (typeof rooms !== 'number') return null
  return rooms === 0 ? 'студия' : `${rooms}-комн`
}

/**
 * Build the COMPACT enrichment request from a lead draft payload — only lead fields, never raw CRM
 * data / secrets. Robust to BOTH lead-draft shapes: the durable deterministic draft
 * (fullName/intentLabel/budgetLabel/area/propertyType/rawText) AND the low-confidence AI partial
 * draft (name/dealType/budgetRaw/budget_max/district/rooms/comment).
 */
function buildEnrichRequest(payload) {
  const p = payload || {}
  const budget =
    trimStr(p.budgetLabel) || trimStr(p.budgetRaw) ||
    (typeof p.budget === 'number' ? p.budget : typeof p.budget_max === 'number' ? p.budget_max : null)
  const missingFields = Array.isArray(p.missingFields) ? p.missingFields.filter((x) => typeof x === 'string') : []
  return {
    name: trimStr(p.fullName) || trimStr(p.name) || null,
    phone: trimStr(p.phone) || null,
    type: trimStr(p.propertyType) || trimStr(p.category) || roomsToFormat(p.rooms) || null,
    intent: trimStr(p.intentLabel) || trimStr(p.intent) || dealTypeLabel(p.dealType) || null,
    budget: budget != null ? budget : null,
    location: trimStr(p.area) || trimStr(p.location) || trimStr(p.district) || null,
    format: trimStr(p.propertyType) || trimStr(p.format) || roomsToFormat(p.rooms) || null,
    notes: trimStr(p.rawText) || trimStr(p.notes) || trimStr(p.comment) || null,
    missingFields,
  }
}

/** Render the "🧠 ИИ-рекомендации" card from a validated enrichment object. */
function renderEnrichmentCard(enrichment) {
  const e = enrichment || {}
  const lines = ['🧠 <b>ИИ-рекомендации</b>', '']
  lines.push(`Качество лида: ${QUALITY_LABEL[e.quality] || 'не определено'}`)
  lines.push(`Риск потери: ${RISK_LABEL[e.risk] || 'не определён'}`)
  if (Array.isArray(e.missingFields) && e.missingFields.length) {
    lines.push('', 'Не хватает:')
    for (const m of e.missingFields) lines.push(`— ${m}`)
  }
  if (Array.isArray(e.questions) && e.questions.length) {
    lines.push('', 'Что уточнить:')
    for (const q of e.questions) lines.push(`— ${q}`)
  }
  if (trimStr(e.clientMessage)) lines.push('', 'Сообщение клиенту:', e.clientMessage.trim())
  if (trimStr(e.nextTask)) lines.push('', 'Следующая задача:', e.nextTask.trim())
  if (trimStr(e.recommendation)) lines.push('', 'Рекомендация:', e.recommendation.trim())
  return lines.join('\n')
}

/**
 * Map a backend /enrich-lead response → the message to show. Honest:
 *  - ok + enrichment → the "🧠 ИИ-рекомендации" card (a real AI call happened + was ledgered);
 *  - aiSkipped (insufficient credits) → credits message;
 *  - anything else (provider/backend failure) → unavailable message (NO fake 🧠).
 */
function messageFromEnrichResponse(resp) {
  if (resp && resp.aiSkipped) return ENRICH_COPY.insufficientCredits
  if (resp && resp.ok === true && resp.enrichment) return renderEnrichmentCard(resp.enrichment)
  return ENRICH_COPY.unavailable
}

/**
 * AI-ENRICHMENT-FAILURE-AND-LEAD-DRAFT-UX-FIX-1 — full outcome mapping. `err` is the error thrown by
 * the bot-side request helper (with `.status` for HTTP failures; absent for network errors). The
 * draft is ALWAYS kept; a failure NEVER fakes a 🧠 ИИ-рекомендации card.
 *   404 → not deployed · 401/403 → access · 5xx/network → server · other 4xx → temporary unavailable
 *   2xx body: aiSkipped → coins · ok+enrichment → 🧠 card · else → temporary unavailable
 */
function messageFromEnrichOutcome(resp, err) {
  if (err) {
    const s = typeof err.status === 'number' ? err.status : null
    if (s === 404) return ENRICH_COPY.notDeployed
    if (s === 401 || s === 403) return ENRICH_COPY.accessError
    if (s === null || s >= 500) return ENRICH_COPY.serverError // network (no status) or 5xx
    return ENRICH_COPY.unavailable // other 4xx → temporary
  }
  return messageFromEnrichResponse(resp)
}

module.exports = {
  ENRICH_COPY,
  QUALITY_LABEL,
  RISK_LABEL,
  buildEnrichRequest,
  renderEnrichmentCard,
  messageFromEnrichResponse,
  messageFromEnrichOutcome,
}
