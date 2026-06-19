// AI-DRAFT-ENRICHMENT-1 — server-side AI enrichment for an existing Telegram lead DRAFT (behind
// the bot's "🧠 Улучшить ИИ" button). It runs the model over the SAME EU-gateway/HMAC transport as
// lead parsing (requestClaudeJson) and RE-VALIDATES the model output server-side into a strict
// schema — the raw model JSON is never trusted. Analysis ONLY: it NEVER triggers a CRM write.
//
// Billing: reuses the existing `lead_parsing` operationType (cost 1 Coin) — NO new operationType,
// NO Prisma enum/schema migration. 3-state coin policy: provider success + parseable output →
// aiUsed=true (charge); provider error / no provider / unparseable output → aiUsed=false (no charge).

import { requestClaudeJson, ProviderUnavailableError } from './claude.service'

export type LeadQuality = 'cold' | 'warm' | 'hot'
export type LeadRisk = 'low' | 'medium' | 'high'

export interface LeadEnrichment {
  quality: LeadQuality
  risk: LeadRisk
  missingFields: string[]
  questions: string[]
  clientMessage: string
  nextTask: string
  recommendation: string
}

// Compact lead draft fields the bot may send (only these — never raw CRM data / secrets).
export interface EnrichDraftInput {
  name?: string
  phone?: string
  type?: string
  intent?: string
  budget?: string | number
  location?: string
  format?: string
  notes?: string
  missingFields?: string[]
}

export const ENRICH_SYSTEM_PROMPT = [
  'Ты — ассистент риелтора. По черновику лида дай краткие практичные рекомендации по продаже.',
  'Анализируй ТОЛЬКО предоставленные поля — не выдумывай телефон, имя, бюджет или факты, которых нет.',
  'Никаких записей в CRM — только анализ. Отвечай ТОЛЬКО строгим JSON без markdown, на русском.',
].join(' ')

export function buildEnrichUserPrompt(draft: EnrichDraftInput): string {
  const d = draft || {}
  const compact = {
    name: d.name ?? null,
    phone: d.phone ? 'есть' : null, // never echo the raw phone into the prompt
    type: d.type ?? null,
    intent: d.intent ?? null,
    budget: d.budget ?? null,
    location: d.location ?? null,
    format: d.format ?? null,
    notes: typeof d.notes === 'string' ? d.notes.slice(0, 400) : null,
    missingFields: Array.isArray(d.missingFields) ? d.missingFields.slice(0, 12) : [],
  }
  return [
    `Черновик лида: ${JSON.stringify(compact)}`,
    '',
    'Верни строго такой JSON:',
    '{',
    '  "quality": "cold" | "warm" | "hot",',
    '  "risk": "low" | "medium" | "high",',
    '  "missingFields": string[],',
    '  "questions": string[],',
    '  "clientMessage": "короткое вежливое сообщение клиенту на русском",',
    '  "nextTask": "краткая формулировка следующей задачи",',
    '  "recommendation": "короткая рекомендация риелтору"',
    '}',
  ].join('\n')
}

// ── server-side validation (never trust raw model JSON) ─────────────────────────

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

function strField(v: unknown, fallback = ''): string {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 600) : fallback
}

function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, 12)
}

function coerceQuality(v: unknown): LeadQuality {
  return v === 'cold' || v === 'warm' || v === 'hot' ? v : 'warm'
}
function coerceRisk(v: unknown): LeadRisk {
  return v === 'low' || v === 'medium' || v === 'high' ? v : 'medium'
}

/**
 * Validate + normalize the model text into the canonical enrichment schema. Returns null ONLY when
 * the text is not a parseable JSON object (caller treats that as aiUsed=false → no charge).
 * Otherwise returns a guaranteed-shape object (missing fields → safe defaults).
 */
export function validateEnrichmentResponse(rawText: string): LeadEnrichment | null {
  let obj: unknown
  try {
    obj = JSON.parse(extractJsonObject(rawText))
  } catch {
    return null
  }
  if (!isPlainObject(obj)) return null
  return {
    quality: coerceQuality(obj.quality),
    risk: coerceRisk(obj.risk),
    missingFields: strArray(obj.missingFields),
    questions: strArray(obj.questions),
    clientMessage: strField(obj.clientMessage),
    nextTask: strField(obj.nextTask),
    recommendation: strField(obj.recommendation),
  }
}

export interface EnrichLeadResult {
  parsed: LeadEnrichment | null
  aiUsed: boolean
  model: string
  inputTokens: number
  outputTokens: number
  durationMs: number
  providerCostUsd: number
  providerCostRub: number
}

/**
 * Run the enrichment over the existing EU-gateway transport. aiUsed=true ONLY when the provider ran
 * AND returned a validatable object — otherwise aiUsed=false so the billing wrapper never charges.
 */
export async function enrichLeadDraft(userId: string, draft: EnrichDraftInput): Promise<EnrichLeadResult> {
  try {
    const r = await requestClaudeJson({
      userId,
      actionType: 'lead_parsing', // reuse existing billing/model-routing path (no new operationType)
      feature: 'telegram_lead_enrichment',
      systemPrompt: ENRICH_SYSTEM_PROMPT,
      userPrompt: buildEnrichUserPrompt(draft),
      // DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — the enrichment JSON (quality/risk/missing/
      // questions/clientMessage/nextTask/recommendation, in Russian) exceeds the lead_parse 300-token
      // budget; without this the answer truncates → invalid JSON → "временно недоступны".
      maxTokens: 1024,
    })
    const parsed = validateEnrichmentResponse(r.text)
    return {
      parsed,
      aiUsed: parsed !== null,
      model: r.model,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      durationMs: r.durationMs,
      providerCostUsd: r.providerCostUsd,
      providerCostRub: r.providerCostRub,
    }
  } catch (err) {
    // ProviderUnavailableError (no provider / call failed) or any error → degrade safely, no charge.
    void (err instanceof ProviderUnavailableError)
    return { parsed: null, aiUsed: false, model: 'local-fallback', inputTokens: 0, outputTokens: 0, durationMs: 0, providerCostUsd: 0, providerCostRub: 0 }
  }
}
