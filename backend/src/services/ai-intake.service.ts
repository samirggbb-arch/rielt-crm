import { parseLeadText, type ParsedLead } from './claude.service'
import { checkAiBalance, spendAiCredits, InsufficientCreditsError, AiBlockedError } from './ai-credits.service'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export type IntakeSource = 'direct_text' | 'forwarded_text' | 'unknown_text'

export interface IntakeSourceMeta {
  forwardFromUserId?: number
  forwardFromUserName?: string | null
  forwardSenderName?: string | null
  forwardFromChatId?: number
  forwardFromChatTitle?: string | null
  forwardOriginType?: string
}

export interface ParseIntakeInput {
  userId: string
  text: string
  source: IntakeSource
  sourceMeta?: IntakeSourceMeta
  checkLeadHeuristic?: boolean
}

export interface IntakeNotLead {
  isLead: false
  source: IntakeSource
  sourceLabel: string
}

export interface IntakeResult {
  isLead: true
  source: IntakeSource
  sourceLabel: string
  parsed: ParsedLead
  aiUsed: boolean
  coinsSpent: number
  warnings?: string[]
}

export type ParseIntakeResult = IntakeResult | IntakeNotLead

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers — no DB, exported for unit tests
// ─────────────────────────────────────────────────────────────────────────────

const LEAD_KEYWORDS = [
  'аренд', 'снять', 'сниму', 'ищу', 'ищем', 'клиент', 'бюджет',
  'комнат', 'студия', 'метро', 'район', 'квартир', 'заезд',
  'переехать', 'жилье', 'жильё', 'однушк', 'двушк', 'трешк',
  'deposit', 'rent', 'looking for',
]

const PHONE_RE = /(?:\+7|7|8)[\s\-]?\(?\d{3}\)?[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}/

const BUDGET_RE = /\d{1,4}\s*(к|тыс|000|руб|₽)/i

export function looksLikeLead(text: string): boolean {
  if (text.length < 8) return false
  const lower = text.toLowerCase()
  if (PHONE_RE.test(text)) return true
  if (BUDGET_RE.test(text)) return true
  if (text.length >= 12 && LEAD_KEYWORDS.some((kw) => lower.includes(kw))) return true
  return false
}

export function detectSourceLabel(source: IntakeSource): string {
  switch (source) {
    case 'forwarded_text': return '📩 Пересланное сообщение'
    case 'direct_text':    return '✍️ Текстовое сообщение'
    default:               return '📝 Сообщение'
  }
}

export function normalizeIntakeText(text: string): string {
  return text.trim().replace(/[ \t]{2,}/g, ' ')
}

export function countMeaningfulFields(parsed: ParsedLead): number {
  let count = 0
  if (parsed.name) count++
  if (parsed.phone) count++
  if (parsed.budget_max) count++
  if (parsed.district) count++
  if (parsed.rooms) count++
  if (parsed.move_date) count++
  if (parsed.pets) count++
  return count
}

// ─────────────────────────────────────────────────────────────────────────────
// Main async function
// ─────────────────────────────────────────────────────────────────────────────

export async function parseIntakeMessage(input: ParseIntakeInput): Promise<ParseIntakeResult> {
  const { userId, source, sourceMeta: _sourceMeta, checkLeadHeuristic = false } = input
  const text = normalizeIntakeText(input.text)
  const sourceLabel = detectSourceLabel(source)

  if (checkLeadHeuristic && !looksLikeLead(text)) {
    return { isLead: false, source, sourceLabel }
  }

  const balanceCheck = await checkAiBalance(userId, 'lead_parsing')
  if (!balanceCheck.allowed) {
    if (balanceCheck.reason === 'ai_blocked') throw new AiBlockedError(userId)
    throw new InsufficientCreditsError(balanceCheck.balance, balanceCheck.cost)
  }

  const parseResult = await parseLeadText(userId, text)

  let coinsSpent = 0
  const warnings: string[] = []

  if (parseResult.aiUsed) {
    try {
      await spendAiCredits(userId, 'lead_parsing', {
        provider: 'anthropic',
        model: parseResult.model,
        inputTokens: parseResult.inputTokens,
        outputTokens: parseResult.outputTokens,
        providerCostUsd: parseResult.providerCostUsd,
        providerCostRub: parseResult.providerCostRub,
        durationMs: parseResult.durationMs,
        callStatus: 'success',
      })
      coinsSpent = 1
    } catch {
      // Race condition: parse succeeded but spend failed — still return result with warning
      warnings.push('coins_spend_failed')
    }
  } else {
    // Fallback parse (no API key or provider error) — mark as low-confidence draft
    warnings.push('fallback_low_confidence')
    if (countMeaningfulFields(parseResult.parsed) < 2) {
      warnings.push('fallback_low_data')
    }
  }

  return {
    isLead: true,
    source,
    sourceLabel,
    parsed: parseResult.parsed,
    aiUsed: parseResult.aiUsed,
    coinsSpent,
    ...(warnings.length ? { warnings } : {}),
  }
}
