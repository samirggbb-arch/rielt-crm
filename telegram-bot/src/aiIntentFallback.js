'use strict'

// TELEGRAM-AI-INTENT-FALLBACK-1 — safety-first AI fallback for inbound Telegram text
// that the deterministic parsers did not understand. This runs ONLY as the LAST
// resort in the single-owner pipeline (see textRouter.js): every deterministic
// handler must have declined first.
//
// ABSOLUTE SAFETY CONTRACT (enforced here, tested in aiIntentFallback.test.js):
//   1. This module NEVER writes to the CRM. It can only (a) hand a *pending draft*
//      to an injected handler (which renders the existing confirm/cancel card), or
//      (b) send a clarification question. A CRM write only ever happens later, from
//      the user's explicit "Подтвердить" tap on the existing audited confirm path.
//   2. AI output is treated as strict JSON only. Malformed JSON, an invalid shape,
//      low confidence, or `requiresConfirmation !== true` ALL collapse to a safe
//      clarification — never a draft, never a write.
//   3. PURE module: no network, no Telegram/CRM/provider/env access, no side effects
//      at import. The AI transport (`classify`) and the effect handlers
//      (createLeadDraft / sendClarification / recordAudit) are INJECTED by bot.js,
//      so the whole thing is deterministically unit-testable with a mocked client.
//      Consistent with the project rule: the bot makes NO direct provider/LLM calls;
//      any AI runs in the backend (see telegram-bot/.env.example).

// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — deterministic supplementation. parseLeadText et al. are
// PURE (no network/provider/env), so importing them keeps this module pure & unit-testable. The
// bot still makes NO direct provider/LLM call; the AI transport stays injected.
const { parseLeadText, extractNegatedFormatLabels, formatBudget } = require('./textToLead')

// Reject anything the model is not clearly sure about.
const MIN_CONFIDENCE = 0.65

// AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — a paid AI call that understands enough commercial context
// must return a useful draft, not a generic "insufficient" reply. A message is a "useful partial
// lead" when it carries at least this many distinct commercial signals (name excluded).
const MIN_PARTIAL_SIGNALS = 2

// Provenance stamped onto every AI-originated draft (req: source metadata).
const AI_FALLBACK_SOURCE = 'telegram_ai_fallback'
const AI_FALLBACK_SOURCE_LABEL = 'AI fallback'

const SUPPORTED_INTENTS = [
  'create_lead',
  'create_task',
  'schedule_showing',
  'create_client',
  'property_note',
  'unknown',
]

// Intents we can map to an EXISTING draft/confirm flow today. Everything else is
// "understood, but not auto-created yet" → clarification, never a silent write.
const DRAFTABLE_INTENTS = ['create_lead']

const PREVIEW_MAX = 280

// ── Russian user-facing copy (concise) ─────────────────────────────────────────
const COPY = {
  // TELEGRAM-AI-FALLBACK-AND-VISIBILITY-1 — this draft came from the AI classifier (visible label).
  leadDraftIntro: '🧠 ИИ-анализ заявки\n\nЯ разобрал сообщение через ИИ. Проверьте данные перед созданием.',
  leadMissingFields:
    'Я понял, что это может быть лид, но не хватает имени и телефона. Напишите, пожалуйста: имя клиента и номер.',
  // The AI was actually tried (classify-intent ran) but still lacked data — say so, so it does
  // not read like a dumb regex parser just failed.
  lowConfidence:
    'Я попробовал разобрать сообщение через ИИ, но данных всё ещё недостаточно.\n\n' +
    'Что нужно сделать?\n1. Создать лида\n2. Создать задачу\n3. Создать показ\n\n' +
    'Например: «Создай клиента Алину, ищет 2-комнатную до 8 млн, телефон +7…»',
  unsupportedIntent:
    'Я понял намерение, но этот тип пока не создаю автоматически. Уточните детали или воспользуйтесь командами.',
}

function previewOf(text) {
  return String(text || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .trim()
    .slice(0, PREVIEW_MAX)
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function finiteNumberOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function trimmedStringOrUndefined(v) {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t ? t : undefined
}

/**
 * Strictly parse + shape-validate the AI response. Accepts a JSON string or an
 * already-parsed object. Returns { ok, value } on success, or { ok:false, error }
 * where error ∈ 'malformed_json' | 'invalid_shape'. NO throwing.
 */
function parseAiIntentResponse(raw) {
  let obj = raw
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw)
    } catch {
      return { ok: false, error: 'malformed_json' }
    }
  }
  if (!isPlainObject(obj)) return { ok: false, error: 'invalid_shape' }

  const intent = obj.intent
  if (typeof intent !== 'string' || !SUPPORTED_INTENTS.includes(intent)) {
    return { ok: false, error: 'invalid_shape' }
  }

  const confidence = finiteNumberOrNull(obj.confidence)
  if (confidence === null || confidence < 0 || confidence > 1) {
    return { ok: false, error: 'invalid_shape' }
  }

  if (typeof obj.summary !== 'string') return { ok: false, error: 'invalid_shape' }

  // Safety block must explicitly require confirmation. This is the hard gate that
  // keeps the AI from ever asserting "just write it".
  const safety = obj.safety
  if (!isPlainObject(safety) || safety.requiresConfirmation !== true || typeof safety.shouldCreateDraft !== 'boolean') {
    return { ok: false, error: 'invalid_shape' }
  }

  const entities = isPlainObject(obj.entities) ? obj.entities : {}
  const missingFields = Array.isArray(obj.missingFields)
    ? obj.missingFields.filter((f) => typeof f === 'string')
    : []

  return {
    ok: true,
    value: {
      intent,
      confidence,
      language: typeof obj.language === 'string' ? obj.language : 'unknown',
      entities,
      missingFields,
      clarificationQuestion: trimmedStringOrUndefined(obj.clarificationQuestion),
      summary: obj.summary,
      safety: { shouldCreateDraft: safety.shouldCreateDraft, requiresConfirmation: true },
    },
  }
}

/**
 * Map validated AI lead entities → a lead draft payload shaped like the existing
 * deterministic lead parse (name/phone/budget_max/district/rooms/move_date/pets),
 * plus AI provenance metadata. This payload feeds the EXISTING lead confirm card.
 */
function buildLeadDraftPayloadFromAi(entities, { originalText, confidence } = {}) {
  const e = entities || {}
  return {
    // canonical fields consumed by the existing lead card / confirm path
    name: trimmedStringOrUndefined(e.clientName) || null,
    phone: trimmedStringOrUndefined(e.phone) || null,
    budget_max: finiteNumberOrNull(e.budget),
    district: trimmedStringOrUndefined(e.propertyAddress) || null,
    rooms: finiteNumberOrNull(e.rooms),
    move_date: trimmedStringOrUndefined(e.date) || null,
    pets: null,
    // extra context kept as metadata (does not affect the deterministic card fields)
    dealType: e.dealType === 'rent' || e.dealType === 'sale' ? e.dealType : undefined,
    comment: trimmedStringOrUndefined(e.comment),
    budgetRaw: trimmedStringOrUndefined(e.budgetRaw),
    // provenance (req 5) — every AI-originated draft must carry this
    source: AI_FALLBACK_SOURCE,
    sourceLabel: AI_FALLBACK_SOURCE_LABEL,
    sourceTextPreview: previewOf(originalText),
    confidence: finiteNumberOrNull(confidence),
  }
}

function hasLeadRequiredFields(payload) {
  // The existing /telegram/bot/leads create requires BOTH a name and a phone.
  return !!(payload && payload.name && payload.phone)
}

// ── AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — lead context + quality classification ─────────────────

const NEXT_ACTION_RE = /(?<![\p{L}])(?:напомн\p{L}*|свяж\p{L}*|связа\p{L}*|перезвон\p{L}*|позвон\p{L}*|контакт\p{L}*)(?![\p{L}])/iu
const PURPOSE_LIVE_RE = /(?<![\p{L}])(?:для\s+жизни|для\s+себя|для\s+проживан\p{L}*|пожить|жить)(?![\p{L}])/iu
const PURPOSE_INVEST_RE = /(?<![\p{L}])(?:инвестиц\p{L}*|под\s+сдачу|для\s+сдачи|для\s+инвестиц\p{L}*)(?![\p{L}])/iu
const PREF_PATTERNS = [
  [/(?<![\p{L}])метро(?![\p{L}])/iu, 'метро'],
  [/(?<![\p{L}])школ\p{L}*/iu, 'школы'],
  [/(?<![\p{L}])(?:детсад\p{L}*|садик\p{L}*|детский\s+сад\p{L}*)/iu, 'садик'],
  [/(?<![\p{L}])парк\p{L}*/iu, 'парк'],
]

function normalizePreferences(p) {
  if (Array.isArray(p)) return p.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
  if (typeof p === 'string' && p.trim()) return p.split(/[,;]+/).map((x) => x.trim()).filter(Boolean)
  return []
}

function detPreferences(text) {
  const s = String(text || '')
  const out = []
  for (const [re, label] of PREF_PATTERNS) if (re.test(s) && !out.includes(label)) out.push(label)
  return out
}

/** Deterministic lead fields from the raw text (pure; reuses parseLeadText). */
function deterministicLeadContext(text) {
  const det = parseLeadText(text) // null when not lead-ish
  const s = String(text || '')
  return {
    leadish: !!det,
    name: det && det.fullName ? det.fullName : null,
    phone: det ? det.phone : null,
    budget: det ? det.budget : null,
    budgetLabel: det ? det.budgetLabel : null,
    location: det ? det.area : null,
    positiveFormat: det ? det.propertyType : null,
    rooms: det ? det.rooms : null,
    dealType: det && det.intent === 'rent' ? 'rent' : det && det.intent === 'buy' ? 'sale' : null,
    negativeFormats: extractNegatedFormatLabels(s),
    preferences: detPreferences(s),
    purpose: PURPOSE_LIVE_RE.test(s) ? 'для жизни' : PURPOSE_INVEST_RE.test(s) ? 'инвестиция' : null,
    nextAction: NEXT_ACTION_RE.test(s) ? 'связаться' : null,
  }
}

/**
 * Merge AI entities (trusted ONLY when the AI was a confident lead source) with the deterministic
 * extraction of the original text. Deterministic signals are ALWAYS counted (regex is reliable
 * regardless of model confidence); AI entities are added only when `aiTrusted`.
 */
function gatherLeadContext({ aiEntities, aiTrusted, text } = {}) {
  const e = aiTrusted && isPlainObject(aiEntities) ? aiEntities : {}
  const det = deterministicLeadContext(text)
  const str = (v) => trimmedStringOrUndefined(v) || null
  const num = (v) => (finiteNumberOrNull(v) != null ? finiteNumberOrNull(v) : null)
  const budget = num(e.budget) != null ? num(e.budget) : det.budget
  const negFromAi = Array.isArray(e.negativeFormats)
    ? e.negativeFormats.filter((x) => typeof x === 'string')
    : str(e.negativeFormat)
      ? [str(e.negativeFormat)]
      : []
  const preferences = Array.from(new Set([...normalizePreferences(e.preferences), ...det.preferences]))
  return {
    name: str(e.clientName) || det.name,
    phone: str(e.phone) || det.phone,
    budget,
    budgetRaw: str(e.budgetRaw) || det.budgetLabel || (budget != null ? formatBudget(budget) : null),
    dealType: e.dealType === 'rent' || e.dealType === 'sale' ? e.dealType : det.dealType,
    location: str(e.location) || str(e.district) || str(e.propertyAddress) || det.location,
    positiveFormat: str(e.propertyType) || det.positiveFormat,
    rooms: num(e.rooms) != null ? num(e.rooms) : det.rooms,
    negativeFormats: negFromAi.length ? negFromAi : det.negativeFormats,
    preferences,
    purpose: str(e.purpose) || det.purpose,
    timeline: str(e.timeline) || str(e.date) || null,
    nextAction: str(e.nextAction) || det.nextAction,
    comment: str(e.comment),
    leadish: det.leadish || !!aiTrusted,
  }
}

/** Count distinct commercial signals (NAME excluded — name is not a commercial signal). */
function commercialSignalCount(ctx) {
  let n = 0
  if (ctx.phone) n++
  if (ctx.budget != null || ctx.budgetRaw) n++
  if (ctx.location) n++
  if (ctx.positiveFormat || (ctx.negativeFormats && ctx.negativeFormats.length)) n++
  if (ctx.dealType || ctx.purpose) n++
  if (ctx.preferences && ctx.preferences.length) n++
  if (ctx.timeline) n++
  if (ctx.nextAction) n++
  return n
}

/** Classify lead quality: complete_lead | useful_partial_lead | truly_insufficient. */
function classifyLeadQuality(ctx) {
  if (ctx.name && ctx.phone) return 'complete_lead'
  if (ctx.leadish && commercialSignalCount(ctx) >= MIN_PARTIAL_SIGNALS) return 'useful_partial_lead'
  return 'truly_insufficient'
}

function purposeLabel(ctx) {
  if (!ctx.purpose) return null
  const verb = ctx.dealType === 'rent' ? 'снять' : 'купить'
  return `${verb} ${ctx.purpose}`
}

function missingForPartial(ctx) {
  const m = ['точное имя'] // partial ⇒ the name is, at best, "возможно …" → always confirm it
  if (!ctx.positiveFormat) m.push('точный формат: 2к / евро-2 / 3к')
  m.push('способ оплаты') // never captured deterministically
  if (!ctx.timeline) m.push(ctx.dealType === 'rent' ? 'срок аренды' : 'срок покупки')
  return m
}

/** Render the "🧠 ИИ-анализ" partial-lead card (pure). Shows only known fields + what's missing. */
function renderAiLeadAnalysisCard(ctx) {
  const lines = ['🧠 <b>ИИ-анализ</b>', '']
  lines.push(`Я понял: это потенциальный ${ctx.dealType === 'rent' ? 'арендатор' : 'покупатель'}.`, '')
  lines.push(`Клиент: ${ctx.name ? `возможно ${ctx.name}` : 'не указан'}`)
  lines.push(`Телефон: ${ctx.phone || 'не указан'}`)
  const purpose = purposeLabel(ctx)
  if (purpose) lines.push(`Цель: ${purpose}`)
  else if (ctx.dealType) lines.push(`Намерение: ${ctx.dealType === 'rent' ? 'аренда' : 'покупка'}`)
  if (ctx.budgetRaw || ctx.budget != null) lines.push(`Бюджет: ${ctx.budgetRaw || formatBudget(ctx.budget)}`)
  if (ctx.positiveFormat) lines.push(`Формат: ${ctx.positiveFormat}`)
  else if (ctx.negativeFormats && ctx.negativeFormats.length) {
    lines.push(ctx.negativeFormats.length === 1 ? `Формат: не ${ctx.negativeFormats[0]}` : `Не подходит: ${ctx.negativeFormats.join(', ')}`)
  }
  if (ctx.location) lines.push(`Локация: ${ctx.location}`)
  if (ctx.preferences && ctx.preferences.length) lines.push(`Важно: ${ctx.preferences.join(', ')}`)
  const missing = missingForPartial(ctx)
  if (missing.length) {
    lines.push('', 'Не хватает:')
    for (const m of missing) lines.push(`— ${m}`)
  }
  lines.push('', 'Рекомендую:', 'Создать лида и задачу «связаться и уточнить запрос».')
  return lines.join('\n')
}

/** Map a merged context → the canonical lead payload shape (consumed by the save path). */
function buildPartialLeadPayload(ctx, originalText) {
  return {
    name: ctx.name || null,
    phone: ctx.phone || null,
    budget_max: ctx.budget != null ? ctx.budget : null,
    district: ctx.location || null,
    rooms: ctx.rooms != null ? ctx.rooms : null,
    move_date: ctx.timeline || null,
    pets: null,
    dealType: ctx.dealType || undefined,
    budgetRaw: ctx.budgetRaw || undefined,
    // rich display metadata (kept for the card / notes; backend ignores unknown keys)
    negativeFormats: ctx.negativeFormats || [],
    preferences: ctx.preferences || [],
    purpose: ctx.purpose || undefined,
    nextAction: ctx.nextAction || undefined,
    comment: ctx.comment || undefined,
    quality: 'useful_partial_lead',
    // provenance
    source: AI_FALLBACK_SOURCE,
    sourceLabel: AI_FALLBACK_SOURCE_LABEL,
    sourceTextPreview: previewOf(originalText),
  }
}

/**
 * Decide what to do with a parsed AI response. Returns a decision describing a
 * SAFE action only — 'create_draft' (pending, confirm-gated) or a clarification.
 * Never returns an instruction to write to the CRM.
 *
 * @returns {{
 *   action: 'create_draft'|'clarify',
 *   reason: string,
 *   message: string,
 *   draft?: { kind: 'lead', payload: object },
 *   audit: { handler: 'ai_fallback', routeResult: string, errorCode?: string }
 * }}
 */
function evaluateAiIntent(parsed, { originalText } = {}) {
  const aiOk = !!(parsed && parsed.ok === true)
  const v = aiOk ? parsed.value : null

  // Recognised NON-lead intents we do not auto-create yet (task/showing/client/note) → never a
  // silent write; ask for confirmation/detail instead. (Unchanged.)
  if (v && v.intent !== 'create_lead' && v.intent !== 'unknown') {
    return {
      action: 'clarify',
      reason: 'unsupported_intent',
      message: v.clarificationQuestion || COPY.unsupportedIntent,
      audit: { handler: 'ai_fallback', routeResult: 'clarification_sent', errorCode: 'unsupported_intent' },
    }
  }

  // The AI is TRUSTED for the draftability DECISION only when it parsed OK, is a confident lead
  // intent, and did not itself decline. Otherwise the decision relies purely on the deterministic
  // signals from the original text (which never lie about a phone/budget/format) — this keeps a
  // low-confidence / vague message from ever auto-drafting (VAGUE-TEXT-FIX preserved).
  const aiLeadTrusted = !!(v && v.intent === 'create_lead' && v.confidence >= MIN_CONFIDENCE && v.safety.shouldCreateDraft)
  // For DISPLAY we surface the model's extracted context for ANY create_lead intent (even lower
  // confidence) — it only enriches a draft we already decided to create (confirm-gated), so it can
  // never turn a non-lead into a write.
  const aiLeadForDisplay = !!(v && v.intent === 'create_lead')
  const decisionCtx = gatherLeadContext({ aiEntities: v ? v.entities : {}, aiTrusted: aiLeadTrusted, text: originalText })
  const quality = classifyLeadQuality(decisionCtx)

  // Complete lead (name + phone) → existing confirm-gated lead draft (unchanged behaviour/copy).
  if (quality === 'complete_lead') {
    const payload = buildLeadDraftPayloadFromAi(
      {
        clientName: decisionCtx.name,
        phone: decisionCtx.phone,
        budget: decisionCtx.budget,
        propertyAddress: decisionCtx.location,
        rooms: decisionCtx.rooms,
        date: decisionCtx.timeline,
        dealType: decisionCtx.dealType,
        comment: decisionCtx.comment,
        budgetRaw: decisionCtx.budgetRaw,
      },
      { originalText, confidence: v ? v.confidence : null },
    )
    return {
      action: 'create_draft',
      reason: 'lead_draft',
      message: COPY.leadDraftIntro,
      draft: { kind: 'lead', payload },
      audit: { handler: 'ai_fallback', routeResult: 'draft_created' },
    }
  }

  // Useful partial lead (≥ MIN_PARTIAL_SIGNALS commercial signals, even without a confident name)
  // → a rich, confirm-gated "🧠 ИИ-анализ" draft instead of a generic insufficient reply. Render
  // from the richer display context so the card surfaces all known fields.
  if (quality === 'useful_partial_lead') {
    const displayCtx = gatherLeadContext({ aiEntities: v ? v.entities : {}, aiTrusted: aiLeadForDisplay, text: originalText })
    return {
      action: 'create_partial_lead_draft',
      reason: 'useful_partial_lead',
      message: renderAiLeadAnalysisCard(displayCtx),
      draft: { kind: 'lead_partial', payload: buildPartialLeadPayload(displayCtx, originalText) },
      audit: { handler: 'ai_fallback', routeResult: 'draft_created', errorCode: 'useful_partial_lead' },
    }
  }

  // Truly insufficient. If the model itself recognised a lead but the fields are too thin, keep
  // the lead-specific copy (preserves TELEGRAM-AI-INTENT-FALLBACK-VAGUE-TEXT-FIX-1). Otherwise
  // (malformed / low-confidence / unknown / no signals) → the generic "AI tried" copy. Reserved
  // for true garbage only: no clear lead intent and no actionable contact/budget/location/need.
  if (aiLeadTrusted) {
    return {
      action: 'clarify',
      reason: 'lead_missing_fields',
      message: COPY.leadMissingFields,
      audit: { handler: 'ai_fallback', routeResult: 'clarification_sent', errorCode: 'missing_fields' },
    }
  }
  const errorCode = !aiOk
    ? (parsed && parsed.error) || 'invalid_shape'
    : v && v.confidence < MIN_CONFIDENCE
      ? 'low_confidence'
      : 'truly_insufficient'
  return {
    action: 'clarify',
    reason: errorCode,
    message: COPY.lowConfidence,
    audit: { handler: 'ai_fallback', routeResult: aiOk ? 'clarification_sent' : 'failed', errorCode },
  }
}

/**
 * Orchestrate the AI fallback: call the injected classifier, validate, decide, and
 * dispatch to the injected effect handlers. Returns true (the fallback always
 * responds — draft or clarification — so it OWNS the message per the pipeline
 * contract). Any classifier failure degrades to a safe clarification.
 *
 * @param {object} opts
 * @param {string} opts.text                 the inbound message text
 * @param {(text:string)=>Promise<any>} opts.classify   injected AI transport (e.g. a
 *        thin backend adapter). MUST NOT be a CRM write. Returns the raw AI JSON.
 * @param {object} opts.handlers
 * @param {(payload:object, ctx:{intro:string})=>Promise<any>} opts.handlers.createLeadDraft
 *        renders the EXISTING pending lead confirm card (confirm-gated).
 * @param {(message:string)=>Promise<any>} opts.handlers.sendClarification
 * @param {(event:object)=>void} [opts.handlers.recordAudit]  best-effort audit hook.
 * @returns {Promise<boolean>}
 */
async function runAiIntentFallback({ text, classify, handlers } = {}) {
  const h = handlers || {}
  const audit = (event) => {
    if (typeof h.recordAudit === 'function') {
      try { h.recordAudit(event) } catch { /* telemetry must never break routing */ }
    }
  }

  audit({ stage: 'attempt', handler: 'ai_fallback', routeResult: 'ai_fallback_used' })

  let raw
  try {
    raw = await classify(text)
  } catch (err) {
    audit({ stage: 'outcome', handler: 'ai_fallback', routeResult: 'failed', errorCode: 'ai_unavailable' })
    if (typeof h.sendClarification === 'function') await h.sendClarification(COPY.lowConfidence)
    return true
  }

  const parsed = parseAiIntentResponse(raw)
  const decision = evaluateAiIntent(parsed, { originalText: text })

  if (decision.action === 'create_draft' && typeof h.createLeadDraft === 'function') {
    await h.createLeadDraft(decision.draft.payload, { intro: decision.message })
  } else if (decision.action === 'create_partial_lead_draft' && typeof h.createPartialLeadDraft === 'function') {
    // AI-LEAD-FALLBACK-DRAFT-QUALITY-1 — rich, confirm-gated partial-lead draft (🧠 ИИ-анализ).
    await h.createPartialLeadDraft(decision.draft.payload, { card: decision.message })
  } else if (typeof h.sendClarification === 'function') {
    // Safe degradation (e.g. no partial handler wired): send the rendered analysis/clarification
    // text. Still NEVER a CRM write.
    await h.sendClarification(decision.message)
  }

  audit({ stage: 'outcome', ...decision.audit })
  return true
}

module.exports = {
  MIN_CONFIDENCE,
  MIN_PARTIAL_SIGNALS,
  AI_FALLBACK_SOURCE,
  AI_FALLBACK_SOURCE_LABEL,
  SUPPORTED_INTENTS,
  DRAFTABLE_INTENTS,
  COPY,
  parseAiIntentResponse,
  buildLeadDraftPayloadFromAi,
  hasLeadRequiredFields,
  evaluateAiIntent,
  runAiIntentFallback,
  // AI-LEAD-FALLBACK-DRAFT-QUALITY-1 (exported for tests)
  deterministicLeadContext,
  gatherLeadContext,
  commercialSignalCount,
  classifyLeadQuality,
  renderAiLeadAnalysisCard,
  buildPartialLeadPayload,
}
