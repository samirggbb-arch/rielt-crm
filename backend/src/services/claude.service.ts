import { createHmac } from 'node:crypto'
import { logAiCall } from './ai-limits.service'
import { resolveModel } from './aiModelRouter.service'
import { computeProviderCost } from './aiProviderCost.service'
import { resolveAiModelForUseCase, recordProviderOutcome, type AiUseCase } from './aiProviderConfig.service'

// MODEL-ROUTER-2 — map the text actionType to an admin-configurable use-case. Unmapped action
// types (e.g. weekly_report) keep the env/static resolveModel behaviour unchanged.
const TEXT_ACTION_TO_USECASE: Record<string, AiUseCase> = {
  lead_parsing: 'lead_parse',
  task_parse: 'task_parse',
  message_reply: 'message_reply',
}

// Exported for unit tests — must match eu-gateway/src/hmac.ts verifySignature format exactly.
// message = timestamp + "." + rawBody  (timestamp = Unix seconds as decimal string)
export function computeGatewaySignature(timestamp: string, body: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
}

export interface ParsedLead {
  name: string | null
  phone: string | null
  budget_max: number | null
  district: string | null
  rooms: number | null
  move_date: string | null
  pets: boolean
  notes: string
}

type ClaudeResponse = {
  content?: Array<{ type?: string; text?: string }>
  usage?: { input_tokens?: number; output_tokens?: number }
  error?: { message?: string }
}

// Words that look like a capitalized name but are actually lead-description words.
// Exported for unit tests.
export const SUSPICIOUS_NAMES = [
  'привет', 'здравствуйте', 'здравствуй', 'добрый', 'добрая',
  'ищу', 'ищем',
  'нужна', 'нужен', 'нужно',
  'сниму', 'снять', 'снимаем', 'снимем',
  'клиент', 'квартира', 'квартиру', 'аренда', 'аренду', 'апартаменты',
] as const

export function isSuspiciousName(name: string): boolean {
  return SUSPICIOUS_NAMES.includes(name.toLowerCase() as typeof SUSPICIOUS_NAMES[number])
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const digits = value.replace(/\D/g, '')
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return `+7${digits.slice(1)}`
  if (digits.length === 10) return `+7${digits}`
  return null
}

function fallbackParse(text: string): ParsedLead {
  const budgetMatch = text.match(/(?:до|бюджет)?\s*(\d{2,4})\s*(к|тыс|000)?/i)
  const roomsMatch = text.match(/(\d)\s*[кк]/i)
  const phoneMatch = text.match(/(?:\+7|7|8)[\s\-]?\(?\d{3}\)?[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}/)
  const words = text.trim().split(/\s+/)
  const candidateName = words[0] && /^[А-ЯЁA-Z][а-яёa-z-]+$/.test(words[0]) ? words[0] : null
  const firstWord = candidateName && !isSuspiciousName(candidateName) ? candidateName : null
  const budgetValue = budgetMatch ? Number(budgetMatch[1]) : null
  const budgetSuffix = budgetMatch?.[2]?.toLowerCase()

  return {
    name: firstWord,
    phone: normalizePhone(phoneMatch?.[0] ?? null),
    budget_max: budgetValue ? budgetValue * (budgetSuffix === 'к' || budgetSuffix === 'тыс' || budgetValue < 1000 ? 1000 : 1) : null,
    district: null,
    rooms: roomsMatch ? Number(roomsMatch[1]) : null,
    move_date: null,
    pets: /кот|кошка|собак|питом|живот/i.test(text),
    notes: text,
  }
}

function extractJson(text: string) {
  const trimmed = text.trim()
  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) throw new Error('CLAUDE_JSON_INVALID')
  return trimmed.slice(start, end + 1)
}

function normalizeParsedLead(value: unknown, rawText: string): ParsedLead {
  const data = typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
  const budget = typeof data['budget_max'] === 'number' ? data['budget_max'] : Number(data['budget_max'])
  const rooms = typeof data['rooms'] === 'number' ? data['rooms'] : Number(data['rooms'])
  return {
    name: typeof data['name'] === 'string' && data['name'].trim() ? data['name'].trim().slice(0, 120) : null,
    phone: normalizePhone(data['phone']),
    budget_max: Number.isFinite(budget) && budget > 0 ? budget : null,
    district: typeof data['district'] === 'string' && data['district'].trim() ? data['district'].trim().slice(0, 120) : null,
    rooms: Number.isInteger(rooms) && rooms > 0 && rooms < 20 ? rooms : null,
    move_date: typeof data['move_date'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data['move_date']) ? data['move_date'] : null,
    pets: Boolean(data['pets']),
    notes: typeof data['notes'] === 'string' && data['notes'].trim() ? data['notes'].trim().slice(0, 1000) : rawText,
  }
}

export interface ParseLeadResult {
  parsed: ParsedLead
  model: string
  provider?: string
  tokensUsed: number
  inputTokens: number
  outputTokens: number
  aiUsed: boolean
  durationMs: number
  providerCostUsd: number
  providerCostRub: number
}

export async function parseLeadText(
  userId: string,
  text: string,
  options?: { plan?: string },
): Promise<ParseLeadResult> {
  const gatewayUrl = process.env.AI_GATEWAY_URL
  const gatewaySecret = process.env.AI_GATEWAY_SHARED_SECRET
  // Transitional: direct Anthropic key kept until gateway is verified in production
  const directApiKey = process.env.ANTHROPIC_API_KEY

  // MODEL-ROUTER-2 — admin config is the source of truth (env fallback). Disabled / unsupported
  // provider / missing key → SAFE local fallback (no provider call), surfaced via diagnostics.
  const routed = await resolveAiModelForUseCase('lead_parse', { plan: options?.plan, actionType: 'lead_parsing' })
  if (!routed.ok) {
    // Preserve the existing aiUsed:false / model:'local-fallback' contract (no regression); the
    // PRECISE reason (provider_disabled / unsupported / key_missing) goes to admin diagnostics.
    void recordProviderOutcome('lead_parse', { ok: false, errorClass: routed.reason })
    return { parsed: fallbackParse(text), model: 'local-fallback', provider: routed.provider, tokensUsed: 0, inputTokens: 0, outputTokens: 0, aiUsed: false, durationMs: 0, providerCostUsd: 0, providerCostRub: 0 }
  }

  if (!gatewayUrl && !directApiKey) {
    return { parsed: fallbackParse(text), model: 'local-fallback', provider: routed.provider, tokensUsed: 0, inputTokens: 0, outputTokens: 0, aiUsed: false, durationMs: 0, providerCostUsd: 0, providerCostRub: 0 }
  }

  const resolution = { model: routed.model, maxTokens: routed.maxTokens }
  const started = Date.now()

  try {
    const bodyStr = JSON.stringify({
      model: resolution.model,
      max_tokens: resolution.maxTokens,
      system: [
        {
          type: 'text',
          text: 'Извлеки из текста данные клиента для аренды недвижимости. Верни только JSON без markdown.',
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [
        {
          role: 'user',
          content: `Текст: ${text}\n\nJSON schema:\n{"name":"имя или null","phone":"телефон +7XXXXXXXXXX или null","budget_max":число или null,"district":"район или null","rooms":число или null,"move_date":"YYYY-MM-DD или null","pets":true/false,"notes":"остальные детали"}`,
        },
      ],
    })

    let fetchUrl: string
    let fetchHeaders: Record<string, string>

    if (gatewayUrl && gatewaySecret) {
      // EU gateway path (primary)
      const timestamp = Math.floor(Date.now() / 1000).toString()
      const sig = computeGatewaySignature(timestamp, bodyStr, gatewaySecret)
      fetchUrl = `${gatewayUrl}/anthropic/v1/messages`
      fetchHeaders = {
        'Content-Type': 'application/json',
        'x-gateway-timestamp': timestamp,
        'x-gateway-signature': sig,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'prompt-caching-2024-07-31',
      }
    } else {
      // Direct Anthropic path (transitional — while gateway is being set up)
      fetchUrl = 'https://api.anthropic.com/v1/messages'
      fetchHeaders = {
        'Content-Type': 'application/json',
        'x-api-key': directApiKey!,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'prompt-caching-2024-07-31',
      }
    }

    const response = await fetch(fetchUrl, {
      method: 'POST',
      headers: fetchHeaders,
      body: bodyStr,
      signal: AbortSignal.timeout(25_000),
    })

    const data = await response.json() as ClaudeResponse
    if (!response.ok) throw new Error(data?.error?.message || `Claude API ${response.status}`)

    const content = Array.isArray(data.content) ? data.content.find((item: { type?: string }) => item.type === 'text') : null
    const parsed = normalizeParsedLead(JSON.parse(extractJson(content?.text || '')), text)
    const inputTokens = Number(data.usage?.input_tokens ?? 0)
    const outputTokens = Number(data.usage?.output_tokens ?? 0)
    const durationMs = Date.now() - started
    const { costUsd, costRub } = computeProviderCost(resolution.model, inputTokens, outputTokens)

    // Fire-and-forget: Supabase may not be configured; must not affect aiUsed return value
    logAiCall({
      userId,
      feature: 'telegram_lead_parsing',
      model: resolution.model,
      tokensUsed: inputTokens + outputTokens,
      durationMs,
      success: true,
    }).catch(() => undefined)

    void recordProviderOutcome('lead_parse', { ok: true })
    return { parsed, model: resolution.model, provider: routed.provider, tokensUsed: inputTokens + outputTokens, inputTokens, outputTokens, aiUsed: true, durationMs, providerCostUsd: costUsd, providerCostRub: costRub }
  } catch (err) {
    // Fire-and-forget: same rationale
    logAiCall({
      userId,
      feature: 'telegram_lead_parsing',
      model: resolution.model,
      durationMs: Date.now() - started,
      success: false,
      error: err instanceof Error ? err.message : 'Unknown Claude error',
    }).catch(() => undefined)
    void recordProviderOutcome('lead_parse', { ok: false, errorClass: 'provider_call_failed' })
    return { parsed: fallbackParse(text), model: 'local-fallback', provider: routed.provider, tokensUsed: 0, inputTokens: 0, outputTokens: 0, aiUsed: false, durationMs: Date.now() - started, providerCostUsd: 0, providerCostRub: 0 }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Generic structured-JSON Claude call (AI-RUNTIME-WEEKLY-REPORT-RUNNER-1)
//
// Task-agnostic provider primitive over the SAME EU-gateway (primary) /
// direct-Anthropic (transitional) HMAC client path `parseLeadText` uses — so the
// AI Runtime weekly_report runner reuses this transport instead of duplicating
// the gateway/HMAC/fetch logic. It returns the model's RAW text (the caller
// parses + validates the JSON for its task). `parseLeadText` is left untouched.
//
// Unlike `parseLeadText` there is NO silent local fallback: when no provider is
// configured or the call fails, it throws `ProviderUnavailableError` so the
// worker maps it to a retryable job failure (and never charges).
// ─────────────────────────────────────────────────────────────────────────────

export class ProviderUnavailableError extends Error {
  constructor(message = 'AI provider unavailable') {
    super(message)
    this.name = 'ProviderUnavailableError'
  }
}

export interface ClaudeJsonRequest {
  /** For per-user usage logging + model routing scope. */
  userId: string
  /** Routing/cost action type (e.g. 'weekly_report'). */
  actionType: string
  /** logAiCall feature label (no PII). */
  feature: string
  /** System instruction (no secrets / no raw CRM PII). */
  systemPrompt: string
  /** User message (bounded; no secrets / no raw CRM PII). */
  userPrompt: string
  plan?: string
  /**
   * DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — optional per-call output budget. The routed/env
   * maxTokens (lead_parsing = 300) is sized for the COMPACT intent/lead-parse JSON and truncates the
   * larger enrichment/assistant JSON → invalid JSON → no result. Callers that need a bigger answer
   * pass this; it RAISES the cap only (never lowers the routed value) and is clamped to a safe ceiling.
   */
  maxTokens?: number
}

export interface ClaudeJsonResult {
  /** Raw model text — the caller extracts/validates JSON for its task. */
  text: string
  model: string
  inputTokens: number
  outputTokens: number
  durationMs: number
  providerCostUsd: number
  providerCostRub: number
}

export async function requestClaudeJson(req: ClaudeJsonRequest): Promise<ClaudeJsonResult> {
  const gatewayUrl = process.env.AI_GATEWAY_URL
  const gatewaySecret = process.env.AI_GATEWAY_SHARED_SECRET
  const directApiKey = process.env.ANTHROPIC_API_KEY

  if (!gatewayUrl && !directApiKey) {
    throw new ProviderUnavailableError('No AI provider configured (AI_GATEWAY_URL / ANTHROPIC_API_KEY unset)')
  }

  // MODEL-ROUTER-2 — admin-configurable text use-cases gate + select the model; unmapped action
  // types (e.g. weekly_report) keep the env/static behaviour unchanged.
  const mappedUseCase = TEXT_ACTION_TO_USECASE[req.actionType]
  let resolution: { model: string; maxTokens: number }
  if (mappedUseCase) {
    const routed = await resolveAiModelForUseCase(mappedUseCase, { plan: req.plan, actionType: req.actionType })
    if (!routed.ok) {
      void recordProviderOutcome(mappedUseCase, { ok: false, errorClass: routed.reason })
      throw new ProviderUnavailableError(routed.reason)
    }
    resolution = { model: routed.model, maxTokens: routed.maxTokens }
  } else {
    const env = resolveModel({ actionType: req.actionType, plan: req.plan })
    resolution = { model: env.model, maxTokens: env.maxTokens }
  }
  // DEBUG-AI-ENRICHMENT-UNAVAILABLE-STAGING-1 — allow a caller to RAISE the output budget (never
  // below the routed value), clamped to a safe ceiling, so large JSON answers aren't truncated.
  const effectiveMaxTokens =
    typeof req.maxTokens === 'number' && req.maxTokens > resolution.maxTokens
      ? Math.min(req.maxTokens, 2048)
      : resolution.maxTokens
  const started = Date.now()
  const bodyStr = JSON.stringify({
    model: resolution.model,
    max_tokens: effectiveMaxTokens,
    system: [{ type: 'text', text: req.systemPrompt, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: req.userPrompt }],
  })

  let fetchUrl: string
  let fetchHeaders: Record<string, string>
  if (gatewayUrl && gatewaySecret) {
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const sig = computeGatewaySignature(timestamp, bodyStr, gatewaySecret)
    fetchUrl = `${gatewayUrl}/anthropic/v1/messages`
    fetchHeaders = {
      'Content-Type': 'application/json',
      'x-gateway-timestamp': timestamp,
      'x-gateway-signature': sig,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'prompt-caching-2024-07-31',
    }
  } else {
    fetchUrl = 'https://api.anthropic.com/v1/messages'
    fetchHeaders = {
      'Content-Type': 'application/json',
      'x-api-key': directApiKey!,
      'anthropic-version': '2023-06-01',
      'anthropic-beta': 'prompt-caching-2024-07-31',
    }
  }

  try {
    const response = await fetch(fetchUrl, {
      method: 'POST',
      headers: fetchHeaders,
      body: bodyStr,
      signal: AbortSignal.timeout(25_000),
    })
    const data = await response.json() as ClaudeResponse
    if (!response.ok) throw new Error(data?.error?.message || `Claude API ${response.status}`)

    const content = Array.isArray(data.content) ? data.content.find((item: { type?: string }) => item.type === 'text') : null
    const inputTokens = Number(data.usage?.input_tokens ?? 0)
    const outputTokens = Number(data.usage?.output_tokens ?? 0)
    const durationMs = Date.now() - started
    const { costUsd, costRub } = computeProviderCost(resolution.model, inputTokens, outputTokens)

    logAiCall({ userId: req.userId, feature: req.feature, model: resolution.model, tokensUsed: inputTokens + outputTokens, durationMs, success: true }).catch(() => undefined)
    if (mappedUseCase) void recordProviderOutcome(mappedUseCase, { ok: true })

    return { text: content?.text ?? '', model: resolution.model, inputTokens, outputTokens, durationMs, providerCostUsd: costUsd, providerCostRub: costRub }
  } catch (err) {
    logAiCall({ userId: req.userId, feature: req.feature, model: resolution.model, durationMs: Date.now() - started, success: false, error: err instanceof Error ? err.message : 'Unknown Claude error' }).catch(() => undefined)
    if (mappedUseCase) void recordProviderOutcome(mappedUseCase, { ok: false, errorClass: 'provider_call_failed' })
    throw new ProviderUnavailableError(err instanceof Error ? err.message : 'AI provider call failed')
  }
}
