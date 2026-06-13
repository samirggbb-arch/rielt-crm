// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — server-side AI intent classifier for the
// bot's draft-only AI fallback (telegram-bot/src/aiIntentFallback.js). It runs the
// model over the SAME EU-gateway/HMAC transport as lead parsing (requestClaudeJson),
// then RE-VALIDATES the model output server-side into a strict schema — the raw model
// JSON is never trusted. The returned classification is draft/clarification material
// only; it NEVER triggers a CRM write (that stays behind the user's explicit confirm).
//
// Billing: reuses the existing `lead_parsing` operationType (cost 1 Coin) — no new
// operationType, no Prisma enum/schema migration. The 3-state coin policy holds:
// provider success + valid output → aiUsed=true (charge); provider error / no provider
// / unparseable output → aiUsed=false (no charge).

import { requestClaudeJson, ProviderUnavailableError } from './claude.service'

export const SUPPORTED_INTENTS = [
  'create_lead',
  'create_task',
  'schedule_showing',
  'create_client',
  'property_note',
  'unknown',
] as const
export type TelegramIntent = (typeof SUPPORTED_INTENTS)[number]

export interface IntentEntities {
  clientName?: string
  phone?: string
  source?: string
  sourceLabel?: string
  propertyAddress?: string
  budget?: number
  budgetRaw?: string
  rooms?: number
  dealType?: 'rent' | 'sale' | 'unknown'
  date?: string
  time?: string
  comment?: string
}

// Mirrors telegram-bot/src/aiIntentFallback.js schema exactly (the bot re-validates).
export interface IntentClassification {
  intent: TelegramIntent
  confidence: number
  language: 'ru' | 'en' | 'mixed' | 'unknown'
  entities: IntentEntities
  missingFields: string[]
  clarificationQuestion?: string
  summary: string
  safety: { shouldCreateDraft: boolean; requiresConfirmation: true }
}

// Safe default returned whenever the provider is unavailable or the model output
// can't be validated. intent=unknown ⇒ the bot asks a clarification (never a draft).
export const UNKNOWN_CLASSIFICATION: IntentClassification = {
  intent: 'unknown',
  confidence: 0,
  language: 'unknown',
  entities: {},
  missingFields: [],
  summary: '',
  safety: { shouldCreateDraft: false, requiresConfirmation: true },
}

export const INTENT_SYSTEM_PROMPT = [
  'Ты — классификатор намерений входящих сообщений риелтора в CRM.',
  'Определи ОДНО намерение и извлеки структурированные данные. Отвечай ТОЛЬКО строгим JSON без markdown.',
  'Никогда не проси и не выполняй прямую запись в CRM — система всегда требует подтверждения пользователем.',
  'Если не уверен — ставь intent "unknown" и низкую confidence. Не выдумывай телефон/имя.',
].join(' ')

export function buildIntentUserPrompt(text: string): string {
  const bounded = String(text || '').slice(0, 2000)
  return [
    `Сообщение: ${bounded}`,
    '',
    'Верни строго такой JSON:',
    '{',
    '  "intent": "create_lead" | "create_task" | "schedule_showing" | "create_client" | "property_note" | "unknown",',
    '  "confidence": число 0..1,',
    '  "language": "ru" | "en" | "mixed" | "unknown",',
    '  "entities": { "clientName"?, "phone"?, "source"?, "sourceLabel"?, "propertyAddress"?, "budget"?:число, "budgetRaw"?, "rooms"?:число, "dealType"?: "rent"|"sale"|"unknown", "date"?, "time"?, "comment"? },',
    '  "missingFields": string[],',
    '  "clarificationQuestion"?: string,',
    '  "summary": string,',
    '  "safety": { "shouldCreateDraft": boolean, "requiresConfirmation": true }',
    '}',
  ].join('\n')
}

// ── server-side validation (never trust the raw model JSON) ─────────────────────

function extractJsonObject(text: string): string {
  const t = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim()
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start === -1 || end === -1 || end < start) return t
  return t.slice(start, end + 1)
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function str(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined
  const t = v.trim()
  return t ? t : undefined
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

function sanitizeEntities(raw: unknown): IntentEntities {
  if (!isPlainObject(raw)) return {}
  const e: IntentEntities = {}
  const cn = str(raw.clientName); if (cn) e.clientName = cn
  const ph = str(raw.phone); if (ph) e.phone = ph
  const so = str(raw.source); if (so) e.source = so
  const sl = str(raw.sourceLabel); if (sl) e.sourceLabel = sl
  const pa = str(raw.propertyAddress); if (pa) e.propertyAddress = pa
  const bd = num(raw.budget); if (bd !== undefined) e.budget = bd
  const br = str(raw.budgetRaw); if (br) e.budgetRaw = br
  const rm = num(raw.rooms); if (rm !== undefined) e.rooms = rm
  if (raw.dealType === 'rent' || raw.dealType === 'sale' || raw.dealType === 'unknown') e.dealType = raw.dealType
  const dt = str(raw.date); if (dt) e.date = dt
  const tm = str(raw.time); if (tm) e.time = tm
  const cm = str(raw.comment); if (cm) e.comment = cm
  return e
}

/**
 * Strictly validate + normalize the model's text into the canonical schema.
 * Returns null ONLY when the text is not parseable as a JSON object (the caller
 * then treats it as aiUsed=false → no charge). Otherwise returns a guaranteed-shape
 * object; `safety.requiresConfirmation` is ALWAYS forced to true.
 */
export function validateIntentResponse(rawText: string): IntentClassification | null {
  let obj: unknown
  try {
    obj = JSON.parse(extractJsonObject(rawText))
  } catch {
    return null
  }
  if (!isPlainObject(obj)) return null

  const intent: TelegramIntent =
    typeof obj.intent === 'string' && (SUPPORTED_INTENTS as readonly string[]).includes(obj.intent)
      ? (obj.intent as TelegramIntent)
      : 'unknown'

  let confidence = num(obj.confidence) ?? 0
  if (confidence < 0) confidence = 0
  if (confidence > 1) confidence = 1

  const language =
    obj.language === 'ru' || obj.language === 'en' || obj.language === 'mixed' ? obj.language : 'unknown'

  const missingFields = Array.isArray(obj.missingFields)
    ? obj.missingFields.filter((f): f is string => typeof f === 'string')
    : []

  return {
    intent,
    confidence,
    language,
    entities: sanitizeEntities(obj.entities),
    missingFields,
    clarificationQuestion: str(obj.clarificationQuestion),
    summary: typeof obj.summary === 'string' ? obj.summary : '',
    // requiresConfirmation is NON-NEGOTIABLE — forced regardless of model output.
    safety: { shouldCreateDraft: isPlainObject(obj.safety) && obj.safety.shouldCreateDraft === true, requiresConfirmation: true },
  }
}

export interface ClassifyIntentResult {
  parsed: IntentClassification
  aiUsed: boolean
  model: string
  inputTokens: number
  outputTokens: number
  durationMs: number
  providerCostUsd: number
  providerCostRub: number
}

/**
 * Run the classifier over the existing EU-gateway transport. aiUsed=true ONLY when
 * the provider ran AND returned a validatable object — otherwise aiUsed=false so the
 * billing wrapper never charges (3-state coin policy).
 */
export async function classifyTelegramIntent(userId: string, text: string): Promise<ClassifyIntentResult> {
  try {
    const r = await requestClaudeJson({
      userId,
      actionType: 'lead_parsing', // reuse existing billing/model-routing path (no new operationType)
      feature: 'telegram_intent_classification',
      systemPrompt: INTENT_SYSTEM_PROMPT,
      userPrompt: buildIntentUserPrompt(text),
    })
    const parsed = validateIntentResponse(r.text)
    return {
      parsed: parsed ?? UNKNOWN_CLASSIFICATION,
      aiUsed: parsed !== null,
      model: r.model,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      durationMs: r.durationMs,
      providerCostUsd: r.providerCostUsd,
      providerCostRub: r.providerCostRub,
    }
  } catch (err) {
    // ProviderUnavailableError (no provider configured / call failed) → no charge.
    if (!(err instanceof ProviderUnavailableError)) {
      // Unexpected error: still degrade safely, never charge.
    }
    return {
      parsed: UNKNOWN_CLASSIFICATION,
      aiUsed: false,
      model: 'local-fallback',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 0,
      providerCostUsd: 0,
      providerCostRub: 0,
    }
  }
}
