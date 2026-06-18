'use strict'

// AI-DRAFT-ENRICHMENT-1 — formats real AI enrichment for an existing lead draft (behind the
// "🧠 Улучшить ИИ" button). PURE module: no network/provider/env/secrets. bot.js builds the compact
// request from the draft payload, POSTs it to the backend /telegram/bot/enrich-lead route (which
// runs the provider + ledgers via lead_parsing), and renders the card returned here. The bot makes
// NO direct LLM call; analysis ONLY — never a CRM write.

const QUALITY_LABEL = { cold: 'холодный', warm: 'тёплый', hot: 'горячий' }
const RISK_LABEL = { low: 'низкий', medium: 'средний', high: 'высокий' }

const ENRICH_COPY = {
  // Provider/backend AI failed → honest message WITHOUT the 🧠 "ИИ-рекомендации" label (no fake card).
  unavailable: '⚠️ Не удалось получить ИИ-анализ. Попробуйте позже — черновик сохранён.',
  // Out of Comisio Coins for the paid analysis.
  insufficientCredits: '🪙 Недостаточно Comisio Coins для ИИ-рекомендаций. Пополните баланс и попробуйте снова.',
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
function buildEnrichRequest(payload) {
  const p = payload || {}
  const budget = p.budgetLabel || (typeof p.budget === 'number' ? p.budget : null)
  const missingFields = Array.isArray(p.missingFields) ? p.missingFields.filter((x) => typeof x === 'string') : []
  return {
    name: trimStr(p.fullName) || trimStr(p.name) || null,
    phone: trimStr(p.phone) || null,
    type: trimStr(p.propertyType) || trimStr(p.category) || null,
    intent: trimStr(p.intentLabel) || trimStr(p.intent) || null,
    budget: budget != null ? budget : null,
    location: trimStr(p.area) || trimStr(p.location) || null,
    format: trimStr(p.propertyType) || trimStr(p.format) || null,
    notes: trimStr(p.rawText) || trimStr(p.notes) || null,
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

module.exports = {
  ENRICH_COPY,
  QUALITY_LABEL,
  RISK_LABEL,
  buildEnrichRequest,
  renderEnrichmentCard,
  messageFromEnrichResponse,
}
