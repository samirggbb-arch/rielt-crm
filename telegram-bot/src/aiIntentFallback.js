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

// Reject anything the model is not clearly sure about.
const MIN_CONFIDENCE = 0.65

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
  // Malformed / invalid shape → safe clarification, audited as failed.
  if (!parsed || parsed.ok !== true) {
    const errorCode = (parsed && parsed.error) || 'invalid_shape'
    return {
      action: 'clarify',
      reason: errorCode,
      message: COPY.lowConfidence,
      audit: { handler: 'ai_fallback', routeResult: 'failed', errorCode },
    }
  }

  const v = parsed.value

  // Low confidence → never draft.
  if (v.confidence < MIN_CONFIDENCE) {
    return {
      action: 'clarify',
      reason: 'low_confidence',
      message: COPY.lowConfidence,
      audit: { handler: 'ai_fallback', routeResult: 'clarification_sent', errorCode: 'low_confidence' },
    }
  }

  // Explicit unknown → ask what to do.
  if (v.intent === 'unknown') {
    return {
      action: 'clarify',
      reason: 'unknown_intent',
      message: COPY.lowConfidence,
      audit: { handler: 'ai_fallback', routeResult: 'clarification_sent' },
    }
  }

  // Draftable intents (today: lead only).
  if (DRAFTABLE_INTENTS.includes(v.intent)) {
    const payload = buildLeadDraftPayloadFromAi(v.entities, {
      originalText,
      confidence: v.confidence,
    })
    // Honor the model's own restraint AND our hard field requirement.
    if (v.safety.shouldCreateDraft && hasLeadRequiredFields(payload)) {
      return {
        action: 'create_draft',
        reason: 'lead_draft',
        message: COPY.leadDraftIntro,
        draft: { kind: 'lead', payload },
        audit: { handler: 'ai_fallback', routeResult: 'draft_created' },
      }
    }
    // Understood as a (possible) lead but WITHOUT name+phone → NEVER a draft. Always
    // the fixed, safe clarification (do not let the model's free-text override it, so a
    // vague message can't produce an empty saveable draft). TELEGRAM-AI-INTENT-FALLBACK-VAGUE-TEXT-FIX-1.
    return {
      action: 'clarify',
      reason: 'lead_missing_fields',
      message: COPY.leadMissingFields,
      audit: { handler: 'ai_fallback', routeResult: 'clarification_sent', errorCode: 'missing_fields' },
    }
  }

  // Recognised intent we do not auto-create yet (task/showing/client/note) →
  // never a silent write; ask for confirmation/detail instead.
  return {
    action: 'clarify',
    reason: 'unsupported_intent',
    message: v.clarificationQuestion || COPY.unsupportedIntent,
    audit: { handler: 'ai_fallback', routeResult: 'clarification_sent', errorCode: 'unsupported_intent' },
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
  } else if (typeof h.sendClarification === 'function') {
    await h.sendClarification(decision.message)
  }

  audit({ stage: 'outcome', ...decision.audit })
  return true
}

module.exports = {
  MIN_CONFIDENCE,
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
}
