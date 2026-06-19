// TELEGRAM-AI-ASSISTANT-MVP-1 — server-side AI assistant for the bot's text assistant mode (daily
// priorities / risk / reply-coach / client status). Runs the model over the SAME EU-gateway/HMAC
// transport as lead parsing (requestClaudeJson) and RE-VALIDATES output server-side into a strict
// schema — raw model JSON is never trusted. Analysis ONLY: it NEVER triggers a CRM write.
//
// Billing: reuses the existing `lead_parsing` operationType (1 Coin) — NO new operationType, NO
// Prisma enum/schema migration. 3-state coin policy: provider success + parseable output →
// aiUsed=true (charge); provider error / unparseable output → aiUsed=false (no charge).

import { requestClaudeJson, ProviderUnavailableError } from './claude.service'

export type AssistantKind = 'daily' | 'risk' | 'reply_coach' | 'client_status'
export const ASSISTANT_KINDS: readonly AssistantKind[] = ['daily', 'risk', 'reply_coach', 'client_status']

// Compact CRM context the bot already builds deterministically. Only these fields are sent — never
// raw/unrelated CRM data or secrets.
export interface AssistantContext {
  question?: string
  today?: unknown
  client?: unknown
  tasks?: unknown[]
  deals?: unknown[]
  properties?: unknown[]
  objectionText?: string
}

export interface AssistantAnswer {
  title: string
  summary: string
  priorities: string[]
  risks: string[]
  suggestedMessages: { soft: string; sales: string; short: string }
  nextActions: string[]
  recommendation: string
}

const KIND_GUIDE: Record<AssistantKind, string> = {
  daily: 'Составь короткий список приоритетов на сегодня по данным CRM. Заполни priorities и nextActions.',
  risk: 'Найди клиентов/сделки с риском потери (без следующего шага, давно без контакта). Заполни risks и nextActions.',
  reply_coach:
    'Помоги ответить клиенту на возражение. Дай 3 варианта в suggestedMessages: soft (мягкий), sales (более продающий), short (короткий). summary — смысл возражения.',
  client_status:
    'Кратко опиши статус клиента ТОЛЬКО по предоставленным полям (не выдумывай). summary — краткая сводка, recommendation — следующий шаг.',
}

export const ASSISTANT_SYSTEM_PROMPT = [
  'Ты — практичный AI-ассистент риелтора внутри CRM. Помогаешь решить, что делать дальше.',
  'Используй ТОЛЬКО предоставленный контекст. НЕ выдумывай клиентов, сделки, задачи, объекты, телефоны, бюджеты.',
  'Никаких записей в CRM — только анализ и текст. Отвечай ТОЛЬКО строгим JSON без markdown, на русском.',
].join(' ')

export function buildAssistantUserPrompt(kind: AssistantKind, context: AssistantContext): string {
  const ctx = context || {}
  // Bound the serialized context so the prompt stays cheap.
  const compact = JSON.stringify({
    question: typeof ctx.question === 'string' ? ctx.question.slice(0, 400) : null,
    today: ctx.today ?? null,
    client: ctx.client ?? null,
    tasks: Array.isArray(ctx.tasks) ? ctx.tasks.slice(0, 20) : [],
    deals: Array.isArray(ctx.deals) ? ctx.deals.slice(0, 20) : [],
    properties: Array.isArray(ctx.properties) ? ctx.properties.slice(0, 20) : [],
    objectionText: typeof ctx.objectionText === 'string' ? ctx.objectionText.slice(0, 400) : null,
  }).slice(0, 4000)
  return [
    `Тип запроса: ${kind}. ${KIND_GUIDE[kind]}`,
    `Контекст CRM: ${compact}`,
    '',
    'Верни строго такой JSON (необязательные поля можно оставить пустыми []/""):',
    '{',
    '  "title": string,',
    '  "summary": string,',
    '  "priorities": string[],',
    '  "risks": string[],',
    '  "suggestedMessages": { "soft": string, "sales": string, "short": string },',
    '  "nextActions": string[],',
    '  "recommendation": string',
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
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, 800) : fallback
}
function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return []
  return v.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.trim().slice(0, 300)).slice(0, 10)
}

/**
 * Validate + normalize the model text into the canonical assistant schema. Returns null ONLY when
 * the text is not a parseable JSON object (caller → aiUsed=false → no charge). Otherwise returns a
 * guaranteed-shape object (missing fields → safe empty arrays/strings).
 */
export function validateAssistantResponse(rawText: string): AssistantAnswer | null {
  let obj: unknown
  try {
    obj = JSON.parse(extractJsonObject(rawText))
  } catch {
    return null
  }
  if (!isPlainObject(obj)) return null
  const sm = isPlainObject(obj.suggestedMessages) ? obj.suggestedMessages : {}
  return {
    title: strField(obj.title),
    summary: strField(obj.summary),
    priorities: strArray(obj.priorities),
    risks: strArray(obj.risks),
    suggestedMessages: { soft: strField(sm.soft), sales: strField(sm.sales), short: strField(sm.short) },
    nextActions: strArray(obj.nextActions),
    recommendation: strField(obj.recommendation),
  }
}

export interface AssistantResult {
  parsed: AssistantAnswer | null
  aiUsed: boolean
  model: string
  inputTokens: number
  outputTokens: number
  durationMs: number
  providerCostUsd: number
  providerCostRub: number
}

/**
 * Run the assistant over the existing EU-gateway transport. aiUsed=true ONLY when the provider ran
 * AND returned a validatable object — otherwise aiUsed=false so the billing wrapper never charges.
 */
export async function runAssistant(userId: string, kind: AssistantKind, context: AssistantContext): Promise<AssistantResult> {
  try {
    const r = await requestClaudeJson({
      userId,
      actionType: 'lead_parsing', // reuse existing billing/model-routing path (no new operationType)
      feature: 'telegram_ai_assistant',
      systemPrompt: ASSISTANT_SYSTEM_PROMPT,
      userPrompt: buildAssistantUserPrompt(kind, context),
      // DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — the assistant JSON (priorities/risks/3 message
      // variants/nextActions/recommendation) also exceeds the lead_parse 300-token budget → truncation.
      maxTokens: 1024,
    })
    const parsed = validateAssistantResponse(r.text)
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
    void (err instanceof ProviderUnavailableError)
    return { parsed: null, aiUsed: false, model: 'local-fallback', inputTokens: 0, outputTokens: 0, durationMs: 0, providerCostUsd: 0, providerCostRub: 0 }
  }
}
