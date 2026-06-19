import crypto from 'crypto'
import prisma from '../utils/prisma'
import { parseLeadText, requestClaudeJson, ProviderUnavailableError, type ParsedLead } from './claude.service'
import { checkAiBalance, spendAiCredits, getAiBalance, InsufficientCreditsError, AiBlockedError } from './ai-credits.service'
import { parseIntakeMessage, type IntakeSource, type IntakeSourceMeta } from './ai-intake.service'
import { classifyTelegramIntent } from './telegram-intent.service'
import { enrichLeadDraft, type EnrichDraftInput } from './telegram-enrich.service'
import { runAssistant, ASSISTANT_KINDS, type AssistantKind, type AssistantContext } from './telegram-assistant.service'
import { logger } from '../utils/logger'
import * as clientsService from './clients.service'
import * as dealsService from './deals.service'
import * as tasksService from './tasks.service'
import { createProperty } from './properties.service'
import { validateCreatePropertyBody } from '../validators/properties.validator'
import { mapTelegramDraftToProperty, type TelegramPropertyDraft } from './telegram-property.service'
import { PROPERTY_PARSE_SYSTEM_PROMPT, buildPropertyParsePrompt, validateParsedProperty } from './telegram-property-parse.service'
import type { DealUpdateInput } from '../validators/deals.validator'
import { normalizeRuPhone, matchClientsByNormalizedPhone } from '../utils/phone'

type RentAction = 'schedule_showing' | 'showing_liked' | 'ready_deposit' | 'to_contract' | 'move_in' | 'reject'
type TelegramRentStage = 'call'
const TELEGRAM_PHONE_RE = /^\+7\s?\(?\d{3}\)?\s?\d{3}-?\d{2}-?\d{2}$/

interface TelegramChatInput {
  chatId: string
  username?: string | null
  firstName?: string | null
  lastName?: string | null
}

interface TelegramLeadInput {
  chatId: string
  fullName: string
  phone: string
  budget?: number | null
  area?: string | null
  moveInDate?: string | null
  residents?: string | null
  pets?: string | null
  notes?: string | null
}

interface TelegramParsedLeadInput {
  chatId: string
  rawText: string
  parsed: ParsedLead
}

interface TelegramShowingInput {
  chatId: string
  dealId: string
  scheduledAt: string
  notes?: string | null
}

function botToken() {
  return process.env.TELEGRAM_BOT_TOKEN || null
}

function botUsername() {
  return process.env.TELEGRAM_BOT_USERNAME || null
}

function publicBotUrl() {
  const username = botUsername()
  return username ? `https://t.me/${username}` : null
}

async function sendTelegramMessage(chatId: string, text: string) {
  const token = botToken()
  if (!token) return
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    })
  } catch {
    // Notification failures must not break the calling flow
  }
}

function formatPhoneFallback(chatId: string) {
  const digits = chatId.replace(/\D/g, '').slice(-7).padStart(7, '0')
  return `+7 (000) ${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5, 7)}`
}

function normalizeTelegramPhone(phone: string) {
  const normalized = phone.trim()
  if (!TELEGRAM_PHONE_RE.test(normalized)) throw new Error('PHONE_INVALID')
  return normalized
}

function daysSince(value: Date) {
  return Math.max(0, Math.floor((Date.now() - value.getTime()) / 86_400_000))
}

async function findSettingsByChatId(chatId: string) {
  const settings = await prisma.userSettings.findFirst({ where: { telegramChatId: chatId } })
  if (!settings) throw new Error('TELEGRAM_NOT_LINKED')
  return settings
}

export async function getBotStatus(chatId: string) {
  const settings = await prisma.userSettings.findFirst({ where: { telegramChatId: chatId } })
  return { linked: Boolean(settings) }
}

export async function getConnectionStatus(userId: string) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  const chatId = settings?.telegramChatId ?? null
  return {
    connected: Boolean(chatId),
    connection: chatId
      ? { chatId, username: null, firstName: null, lastName: null, linkedAt: settings!.updatedAt.toISOString() }
      : null,
    botUsername: botUsername(),
    botUrl: publicBotUrl(),
  }
}

export async function createLinkToken(userId: string) {
  const token = `RIELT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

  await prisma.telegramLinkToken.deleteMany({ where: { userId, usedAt: null } })

  const linkToken = await prisma.telegramLinkToken.create({
    data: { userId, token, expiresAt },
  })

  return {
    token: linkToken.token,
    expiresAt: linkToken.expiresAt.toISOString(),
    command: `/start ${linkToken.token}`,
    botUsername: botUsername(),
    botUrl: publicBotUrl(),
  }
}

export async function revokeConnection(userId: string) {
  await prisma.userSettings.upsert({
    where: { userId },
    update: { telegramChatId: null },
    create: { userId, telegramChatId: null },
  })
}

export async function linkChatByToken(token: string, chat: TelegramChatInput) {
  const normalizedToken = token.trim().toUpperCase()
  const linkToken = await prisma.telegramLinkToken.findUnique({ where: { token: normalizedToken } })

  if (!linkToken || linkToken.usedAt) throw new Error('TOKEN_INVALID')
  if (linkToken.expiresAt.getTime() < Date.now()) throw new Error('TOKEN_EXPIRED')

  await prisma.$transaction([
    prisma.userSettings.upsert({
      where: { userId: linkToken.userId },
      update: { telegramChatId: chat.chatId },
      create: { userId: linkToken.userId, telegramChatId: chat.chatId },
    }),
    prisma.telegramLinkToken.update({
      where: { id: linkToken.id },
      data: { usedAt: new Date() },
    }),
  ])

  return { success: true }
}

export async function createLeadFromTelegram(input: TelegramLeadInput) {
  const settings = await findSettingsByChatId(input.chatId)
  const email = `telegram-${input.chatId}-${Date.now()}@rieltcrm.local`
  const notes = [
    input.notes,
    input.area ? `Район: ${input.area}` : null,
    input.moveInDate ? `Дата заезда: ${input.moveInDate}` : null,
    input.residents ? `Жильцы: ${input.residents}` : null,
    input.pets ? `Животные: ${input.pets}` : null,
    'Источник: Telegram-бот',
  ].filter(Boolean).join('\n')

  const client = await clientsService.createClient(settings.userId, {
    fullName: input.fullName,
    phone: normalizeTelegramPhone(input.phone),
    email,
    status: 'Hot',
    budget: input.budget ?? null,
    notes,
  })

  const deal = await dealsService.createDeal(settings.userId, {
    title: `Аренда · ${input.fullName}`,
    dealType: 'rent',
    clientId: client.id,
    propertyId: null,
    amount: input.budget ?? 0,
    commissionPercent: null,
    status: 'inquiry',
    pipelineStage: 'new_lead',
    probability: 30,
    expectedCloseDate: null,
    lostReason: null,
    rentDetails: {
      monthlyBudget: input.budget ?? null,
      moveInDate: input.moveInDate ?? null,
      residents: input.residents ?? null,
      pets: input.pets ?? null,
      tenantDecision: 'new',
    },
    notes,
  })

  await prisma.dealTask.create({
    data: {
      userId: settings.userId,
      dealId: deal.id,
      title: 'Созвониться с арендатором из Telegram',
      dueDate: new Date(),
      priority: 'high',
    },
  })

  return { client, deal: await dealsService.getDeal(deal.id, settings.userId) }
}

export async function parseLeadTextFromTelegram(chatId: string, rawText: string) {
  const settings = await findSettingsByChatId(chatId)

  // Check Comisio Coins balance before calling provider
  const balanceCheck = await checkAiBalance(settings.userId, 'lead_parsing')

  if (!balanceCheck.allowed) {
    return {
      aiSkipped: true,
      reason: 'insufficient_credits' as const,
      balance: balanceCheck.balance,
      parsed: null,
    }
  }

  const parseResult = await parseLeadText(settings.userId, rawText)

  // Spend 1 Coin only when the AI provider actually ran (not a local fallback)
  if (parseResult.aiUsed) {
    await spendAiCredits(settings.userId, 'lead_parsing', {
      provider: parseResult.provider ?? 'anthropic', // MODEL-ROUTER-2 — admin-resolved provider
      model: parseResult.model,
      inputTokens: parseResult.inputTokens,
      outputTokens: parseResult.outputTokens,
      providerCostUsd: parseResult.providerCostUsd,
      providerCostRub: parseResult.providerCostRub,
      durationMs: parseResult.durationMs,
      callStatus: 'success',
    })
  }

  return {
    aiSkipped: false,
    parsed: parseResult.parsed,
    aiUsed: parseResult.aiUsed,
  }
}

// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — classify an inbound message the bot's
// deterministic parsers didn't understand. Mirrors parseLeadTextFromTelegram's
// balance/spend pattern exactly (reuses the `lead_parsing` operationType — no new
// operationType, no migration). The classification is draft/clarification material
// only; this NEVER writes to the CRM.
export async function classifyIntentFromTelegram(chatId: string, rawText: string) {
  const settings = await findSettingsByChatId(chatId)

  // Check Comisio Coins balance before calling the provider.
  const balanceCheck = await checkAiBalance(settings.userId, 'lead_parsing')
  if (!balanceCheck.allowed) {
    return {
      aiSkipped: true,
      reason: 'insufficient_credits' as const,
      balance: balanceCheck.balance,
      classification: null,
    }
  }

  const result = await classifyTelegramIntent(settings.userId, rawText)

  // Spend 1 Coin ONLY when the provider actually ran AND returned a valid result.
  if (result.aiUsed) {
    await spendAiCredits(settings.userId, 'lead_parsing', {
      provider: 'anthropic',
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      providerCostUsd: result.providerCostUsd,
      providerCostRub: result.providerCostRub,
      durationMs: result.durationMs,
      callStatus: 'success',
      relatedEntityType: 'telegram_intent_classification',
    })
  }

  // Mark feature/source/intent in logging (no PII — only the intent label).
  logger.info('[telegram intent classify]', {
    feature: 'telegram_intent_classification',
    source: 'telegram_ai_fallback',
    intent: result.parsed.intent,
    aiUsed: result.aiUsed,
  })

  return { aiSkipped: false, aiUsed: result.aiUsed, classification: result.parsed }
}

// AI-DRAFT-ENRICHMENT-1 — real AI enrichment for an existing lead DRAFT (behind "🧠 Улучшить ИИ").
// Analysis ONLY (no CRM write). Balance-gated; charges 1 Coin via the existing `lead_parsing`
// operationType ONLY when the provider actually ran and returned a valid object (3-state policy).
export async function enrichLeadFromTelegram(chatId: string, draft: EnrichDraftInput) {
  const settings = await findSettingsByChatId(chatId)

  const balanceCheck = await checkAiBalance(settings.userId, 'lead_parsing')
  if (!balanceCheck.allowed) {
    return { ok: false as const, aiSkipped: true as const, reason: 'insufficient_credits' as const, balance: balanceCheck.balance, enrichment: null }
  }

  const result = await enrichLeadDraft(settings.userId, draft || {})

  // Provider unavailable / unparseable output → no charge, honest failure (bot shows unavailable).
  if (!result.aiUsed || !result.parsed) {
    return { ok: false as const, aiUsed: false as const, enrichment: null }
  }

  await spendAiCredits(settings.userId, 'lead_parsing', {
    provider: 'anthropic',
    model: result.model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    providerCostUsd: result.providerCostUsd,
    providerCostRub: result.providerCostRub,
    durationMs: result.durationMs,
    callStatus: 'success',
    relatedEntityType: 'telegram_lead_enrichment',
  })

  logger.info('[telegram lead enrich]', { feature: 'telegram_lead_enrichment', source: 'telegram_draft_enrich', aiUsed: true })

  return { ok: true as const, aiSkipped: false as const, aiUsed: true as const, enrichment: result.parsed, usage: { ledgered: true } }
}

// TELEGRAM-AI-ASSISTANT-MVP-1 — real AI assistant answer (daily / risk / reply_coach / client_status).
// Analysis ONLY (no CRM write). Balance-gated; charges 1 Coin via the existing `lead_parsing`
// operationType ONLY when the provider actually ran and returned a valid object (3-state policy).
export async function assistantFromTelegram(chatId: string, kind: string, context: AssistantContext) {
  if (!(ASSISTANT_KINDS as readonly string[]).includes(kind)) {
    return { ok: false as const, error: 'invalid_kind' as const, answer: null }
  }
  const settings = await findSettingsByChatId(chatId)

  const balanceCheck = await checkAiBalance(settings.userId, 'lead_parsing')
  if (!balanceCheck.allowed) {
    return { ok: false as const, aiSkipped: true as const, reason: 'insufficient_credits' as const, balance: balanceCheck.balance, answer: null }
  }

  const result = await runAssistant(settings.userId, kind as AssistantKind, context || {})

  // Provider unavailable / unparseable → no charge, honest failure (bot shows unavailable).
  if (!result.aiUsed || !result.parsed) {
    return { ok: false as const, aiUsed: false as const, answer: null }
  }

  await spendAiCredits(settings.userId, 'lead_parsing', {
    provider: 'anthropic',
    model: result.model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    providerCostUsd: result.providerCostUsd,
    providerCostRub: result.providerCostRub,
    durationMs: result.durationMs,
    callStatus: 'success',
    relatedEntityType: 'telegram_ai_assistant',
  })

  logger.info('[telegram ai assistant]', { feature: 'telegram_ai_assistant', kind, aiUsed: true })

  return { ok: true as const, aiSkipped: false as const, aiUsed: true as const, answer: result.parsed, usage: { ledgered: true } }
}

export async function parseIntakeFromTelegram(
  chatId: string,
  text: string,
  source: IntakeSource,
  sourceMeta?: IntakeSourceMeta,
) {
  const settings = await findSettingsByChatId(chatId)
  try {
    const result = await parseIntakeMessage({
      userId: settings.userId,
      text,
      source,
      sourceMeta,
      checkLeadHeuristic: true,
    })
    return result
  } catch (err) {
    if (err instanceof InsufficientCreditsError || err instanceof AiBlockedError) {
      return {
        isLead: true as const,
        aiSkipped: true as const,
        source,
        sourceLabel: source === 'forwarded_text' ? '📩 Пересланное сообщение' : '✍️ Текстовое сообщение',
        balance: err instanceof InsufficientCreditsError ? err.balance : 0,
      }
    }
    throw err
  }
}

export async function createParsedLeadFromTelegram(input: TelegramParsedLeadInput) {
  const parsed = input.parsed
  const fullName = parsed.name || 'Клиент из Telegram'
  const notes = [
    parsed.notes,
    parsed.district ? `Район: ${parsed.district}` : null,
    parsed.rooms ? `Комнат: ${parsed.rooms}` : null,
    parsed.move_date ? `Дата заезда: ${parsed.move_date}` : null,
    parsed.pets ? 'Животные: да' : null,
    `Исходный текст: ${input.rawText}`,
    'Источник: Telegram AI-парсинг',
  ].filter(Boolean).join('\n')

  return createLeadFromTelegram({
    chatId: input.chatId,
    fullName,
    phone: parsed.phone ?? formatPhoneFallback(input.chatId),
    budget: parsed.budget_max,
    area: parsed.district,
    moveInDate: parsed.move_date,
    residents: parsed.rooms ? `${parsed.rooms}к` : null,
    pets: parsed.pets ? 'да' : null,
    notes,
  })
}

// TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — create a text-only property from a confirmed Telegram draft.
// CRM write happens ONLY here (after the user tapped ✅ Создать объект). The userId is resolved
// server-side from the bound chatId — never trusted from the bot payload — and ALL writes are scoped
// to it. Reuses the existing properties.service + validator (no new property schema/migration).
export async function createPropertyFromTelegram(chatId: string, draft: TelegramPropertyDraft) {
  // Resolve the owner from the bound chat. Unbound chat → honest failure, NEVER a write.
  let settings
  try {
    settings = await findSettingsByChatId(chatId)
  } catch {
    return { ok: false as const, code: 'not_linked' as const }
  }

  const mapped = mapTelegramDraftToProperty(draft)
  if (!mapped.ok) {
    return { ok: false as const, code: 'validation_failed' as const, missingFields: mapped.missingFields }
  }

  // Defensive re-validation through the canonical create validator (enum/required normalization).
  let input
  try {
    input = validateCreatePropertyBody(mapped.body)
  } catch (err) {
    const field = err instanceof Error ? err.message.replace(/_INVALID$/i, '').toLowerCase() : 'payload'
    return { ok: false as const, code: 'validation_failed' as const, missingFields: [field] }
  }

  const property = await createProperty(settings.userId, input)
  return {
    ok: true as const,
    property: {
      id: property.id,
      title: property.address, // create sets title = address
      address: property.address,
      price: property.price,
      listingCategory: property.listingCategory,
      propertyType: property.propertyType,
    },
  }
}

// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — AI parse of an UNCLEAR/typo property-add message
// into a draft (analysis ONLY — NEVER writes to CRM; the confirm-gated /bot/parsed-properties create
// is unchanged). Balance-gated; charges 1 Coin via the existing `lead_parsing` operationType ONLY
// when the provider actually ran AND returned a USEFUL parse (3-state policy). relatedEntityType =
// 'telegram_property_parse' so admin finance can label it distinctly (no new operationType/migration).
export async function parsePropertyFromTelegram(chatId: string, rawText: string) {
  let settings
  try {
    settings = await findSettingsByChatId(chatId)
  } catch {
    return { ok: false as const, code: 'not_linked' as const, aiUsed: false as const, draft: null }
  }

  const balanceCheck = await checkAiBalance(settings.userId, 'lead_parsing')
  if (!balanceCheck.allowed) {
    return { ok: false as const, code: 'insufficient_credits' as const, aiUsed: false as const, balance: balanceCheck.balance, draft: null }
  }

  let r
  try {
    r = await requestClaudeJson({
      userId: settings.userId,
      actionType: 'lead_parsing', // reuse existing billing/model-routing path (no new operationType)
      feature: 'telegram_property_parse',
      systemPrompt: PROPERTY_PARSE_SYSTEM_PROMPT,
      userPrompt: buildPropertyParsePrompt(rawText),
      maxTokens: 1024,
    })
  } catch (err) {
    void (err instanceof ProviderUnavailableError)
    return { ok: false as const, code: 'provider_unavailable' as const, aiUsed: false as const, draft: null }
  }

  const draft = validateParsedProperty(r.text, rawText)
  if (!draft) {
    // Provider ran but the output was not a useful parse → honest failure, NO charge.
    return { ok: false as const, code: 'invalid_ai_response' as const, aiUsed: false as const, draft: null }
  }

  await spendAiCredits(settings.userId, 'lead_parsing', {
    provider: 'anthropic',
    model: r.model,
    inputTokens: r.inputTokens,
    outputTokens: r.outputTokens,
    providerCostUsd: r.providerCostUsd,
    providerCostRub: r.providerCostRub,
    durationMs: r.durationMs,
    callStatus: 'success',
    relatedEntityType: 'telegram_property_parse',
  })

  logger.info('[telegram property parse]', { feature: 'telegram_property_parse', aiUsed: true, confidence: draft.confidence })
  return { ok: true as const, aiUsed: true as const, parserSource: 'ai' as const, confidence: draft.confidence, draft }
}

export async function listActiveRentDealsForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)
  return (await dealsService.listDeals(settings.userId))
    .filter((deal) => deal.dealType === 'rent' && deal.pipelineStage !== 'move_in' && deal.pipelineStage !== 'rejected')
    .slice(0, 10)
    .map((deal) => ({
      id: deal.id,
      title: deal.title,
      amount: deal.amount,
      pipelineStage: deal.pipelineStage,
      clientName: deal.client?.fullName ?? 'Клиент',
      clientPhone: deal.client?.phone ?? '',
      moveInDate: (deal.rentDetails as Record<string, unknown>)?.moveInDate ?? null,
      area: typeof deal.notes === 'string' ? (deal.notes.match(/Район: (.+)/)?.[1] ?? null) : null,
    }))
}

// ─── TODAY dashboard ─────────────────────────────────────────────────────────

// Thresholds for stale/stuck detection
const STALE_MS = 3 * 86_400_000 // Deal.updatedAt proxy for last contact (no lastContactedAt field)
const STUCK_MS = 7 * 86_400_000 // Decision-pending stages with no movement

const INACTIVE_STAGES = ['move_in', 'rejected', 'closed', 'cancelled']
const STUCK_STAGES    = ['call', 'thinking', 'viewing', 'documents']
const TODAY_TAKE      = 5

export interface TodayShowing {
  id: string
  dealId: string
  dealTitle: string
  clientName: string | null
  address: string | null
  scheduledAt: string // ISO
}

export interface TodayTask {
  id: string
  title: string
  dealId: string | null
  dealTitle: string | null
  dueDate: string | null // ISO
  daysOverdue: number    // 0 for tasksToday
}

export interface TodayDealSummary {
  id: string
  dealTitle: string
  clientName: string | null
  clientPhone: string | null
  stage: string
  daysSinceUpdate: number
}

export interface TodayDashboard {
  showingsToday: TodayShowing[]
  showingsTomorrow: TodayShowing[]
  overdueTasks: TodayTask[]
  tasksToday: TodayTask[]
  /** Active deals not updated in 3+ days — Deal.updatedAt is the contact-recency proxy. */
  staleDeals: TodayDealSummary[]
  /** Deals stuck in call/thinking/viewing/documents for 7+ days with no update. */
  stuckDeals: TodayDealSummary[]
}

export async function getTodayForChat(chatId: string): Promise<TodayDashboard> {
  const settings = await findSettingsByChatId(chatId)
  const userId = settings.userId

  const now = new Date()
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const dayAfter = new Date(tomorrow)
  dayAfter.setDate(dayAfter.getDate() + 1)
  const staleBefore = new Date(now.getTime() - STALE_MS)
  const stuckBefore  = new Date(now.getTime() - STUCK_MS)

  const showingInclude = {
    deal: {
      include: {
        client:   { select: { fullName: true } },
        property: { select: { address: true } },
      },
    },
  } as const

  const [
    showingsToday,
    showingsTomorrow,
    overdueTasks,
    tasksToday,
    staleDeals,
    stuckDeals,
  ] = await Promise.all([
    // Planned showings today
    prisma.dealShowing.findMany({
      where: { userId, result: 'planned', date: { gte: today, lt: tomorrow } },
      include: showingInclude,
      orderBy: { date: 'asc' },
      take: TODAY_TAKE,
    }),
    // Planned showings tomorrow
    prisma.dealShowing.findMany({
      where: { userId, result: 'planned', date: { gte: tomorrow, lt: dayAfter } },
      include: showingInclude,
      orderBy: { date: 'asc' },
      take: TODAY_TAKE,
    }),
    // Open tasks with dueDate before today (overdue)
    prisma.dealTask.findMany({
      where: { userId, status: 'open', dueDate: { lt: today } },
      include: { deal: { select: { id: true, title: true } } },
      orderBy: { dueDate: 'asc' }, // oldest overdue first
      take: TODAY_TAKE,
    }),
    // Open tasks due today
    prisma.dealTask.findMany({
      where: { userId, status: 'open', dueDate: { gte: today, lt: tomorrow } },
      include: { deal: { select: { id: true, title: true } } },
      orderBy: { dueDate: 'asc' },
      take: TODAY_TAKE,
    }),
    // Active deals not updated in 3+ days — proxy for "no contact"
    prisma.deal.findMany({
      where: { userId, stage: { notIn: INACTIVE_STAGES }, updatedAt: { lt: staleBefore } },
      include: { client: { select: { fullName: true, phone: true } } },
      orderBy: { updatedAt: 'asc' }, // most stale first
      take: TODAY_TAKE,
    }),
    // Deals stuck in a decision stage for 7+ days
    prisma.deal.findMany({
      where: { userId, stage: { in: STUCK_STAGES }, updatedAt: { lt: stuckBefore } },
      include: { client: { select: { fullName: true, phone: true } } },
      orderBy: { updatedAt: 'asc' }, // most stuck first
      take: TODAY_TAKE,
    }),
  ])

  const mapShowing = (s: typeof showingsToday[number]): TodayShowing => ({
    id: s.id,
    dealId: s.dealId,
    dealTitle: s.deal.title,
    clientName: s.deal.client?.fullName ?? null,
    address: s.address ?? s.deal.property?.address ?? null,
    scheduledAt: s.date.toISOString(),
  })

  const mapTask = (t: typeof overdueTasks[number]): TodayTask => ({
    id: t.id,
    title: t.title,
    dealId: t.dealId,
    dealTitle: t.deal?.title ?? null,
    dueDate: t.dueDate?.toISOString() ?? null,
    daysOverdue: t.dueDate ? daysSince(t.dueDate) : 0,
  })

  const mapDeal = (d: typeof staleDeals[number]): TodayDealSummary => ({
    id: d.id,
    dealTitle: d.title,
    clientName: d.client?.fullName ?? null,
    clientPhone: d.client?.phone ?? null,
    stage: d.stage,
    daysSinceUpdate: daysSince(d.updatedAt),
  })

  return {
    showingsToday:    showingsToday.map(mapShowing),
    showingsTomorrow: showingsTomorrow.map(mapShowing),
    overdueTasks:     overdueTasks.map(mapTask),
    tasksToday:       tasksToday.map((t) => ({ ...mapTask(t), daysOverdue: 0 })),
    staleDeals:       staleDeals.map(mapDeal),
    stuckDeals:       stuckDeals.map(mapDeal),
  }
}

export async function getStatsForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  const [dealsCount, closedCount, clientsCount] = await Promise.all([
    prisma.deal.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
    prisma.deal.count({ where: { userId: settings.userId, closedAt: { gte: startOfMonth } } }),
    prisma.client.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
  ])

  return { dealsCount, closedCount, clientsCount }
}

export async function performRentActionFromTelegram(chatId: string, dealId: string, action: RentAction, reason?: string | null) {
  const settings = await findSettingsByChatId(chatId)
  return dealsService.performRentAction(dealId, settings.userId, {
    action,
    scheduledAt: null,
    notes: 'Действие из Telegram-бота',
    reason: action === 'reject' ? (reason || 'Отказ из Telegram-бота') : null,
  })
}

export async function patchRentStageFromTelegram(chatId: string, dealId: string, stage: TelegramRentStage) {
  const settings = await findSettingsByChatId(chatId)
  return dealsService.patchDealStage(dealId, settings.userId, stage, 'inquiry')
}

export async function scheduleShowingFromTelegram(input: TelegramShowingInput) {
  const settings = await findSettingsByChatId(input.chatId)
  return dealsService.performRentAction(input.dealId, settings.userId, {
    action: 'schedule_showing',
    scheduledAt: input.scheduledAt,
    notes: input.notes || 'Показ запланирован из Telegram-бота',
    reason: null,
  })
}

export async function listPendingShowingReminders() {
  const from = new Date(Date.now() + 25 * 60 * 1000)
  const to = new Date(Date.now() + 35 * 60 * 1000)

  const showings = await prisma.dealShowing.findMany({
    where: { reminderSent: false, date: { gte: from, lte: to } },
    include: {
      deal: { include: { client: true, property: true } },
      user: { include: { settings: true } },
    },
  })

  const toUpdate = showings.filter((s) => s.user.settings?.telegramChatId)
  if (toUpdate.length) {
    await prisma.dealShowing.updateMany({
      where: { id: { in: toUpdate.map((s) => s.id) } },
      data: { reminderSent: true },
    })
  }

  return toUpdate.map((s) => ({
    showingId: s.id,
    dealId: s.dealId,
    chatId: s.user.settings!.telegramChatId!,
    dealTitle: s.deal.title,
    clientName: s.deal.client?.fullName ?? null,
    propertyAddress: s.deal.property?.address ?? s.address ?? null,
    scheduledAt: s.date.toISOString(),
  }))
}

export async function listPendingPostShowingPrompts() {
  const before = new Date(Date.now() - 30 * 60 * 1000)

  const showings = await prisma.dealShowing.findMany({
    where: { postShowingPromptSent: false, result: 'planned', date: { lte: before } },
    include: {
      deal: true,
      user: { include: { settings: true } },
    },
    take: 50,
  })

  const active = showings.filter(
    (s) => !['thinking', 'contract', 'move_in', 'rejected'].includes(s.deal.stage) && s.user.settings?.telegramChatId,
  )

  if (active.length) {
    await prisma.dealShowing.updateMany({
      where: { id: { in: active.map((s) => s.id) } },
      data: { postShowingPromptSent: true },
    })
  }

  return active.map((s) => ({
    showingId: s.id,
    dealId: s.dealId,
    chatId: s.user.settings!.telegramChatId!,
    dealTitle: s.deal.title,
    clientName: null as string | null,
  }))
}

export async function listPendingFollowUps() {
  const staleBefore = new Date(Date.now() - 3 * 86_400_000)
  const sentBefore = new Date(Date.now() - 7 * 86_400_000)

  const deals = await prisma.deal.findMany({
    where: {
      stage: 'thinking',
      updatedAt: { lt: staleBefore },
      OR: [{ followUpSentAt: null }, { followUpSentAt: { lt: sentBefore } }],
    },
    include: {
      client: true,
      user: { include: { settings: true } },
    },
    take: 50,
  })

  const toNotify = deals.filter((d) => d.user.settings?.telegramChatId)

  if (toNotify.length) {
    await prisma.deal.updateMany({
      where: { id: { in: toNotify.map((d) => d.id) } },
      data: { followUpSentAt: new Date() },
    })
  }

  return toNotify.map((d) => ({
    dealId: d.id,
    chatId: d.user.settings!.telegramChatId!,
    dealTitle: d.title,
    clientName: d.client?.fullName ?? null,
    silentDays: daysSince(d.updatedAt),
  }))
}

// ─── Notification helpers ────────────────────────────────────────────────────

export async function newClientNotification(userId: string, client: { fullName: string; phone: string }) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  if (!settings?.telegramChatId) return
  await sendTelegramMessage(settings.telegramChatId, `🆕 Новый клиент: ${client.fullName}, ${client.phone}`)
}

export async function showingReminderNotification(userId: string, showing: { address?: string | null; date: Date }) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  if (!settings?.telegramChatId) return
  const time = showing.date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
  const address = showing.address || 'адрес не указан'
  await sendTelegramMessage(settings.telegramChatId, `📅 Показ завтра: ${address} в ${time}`)
}

export async function dealClosedNotification(userId: string, deal: { title: string; commissionAmount?: number | null }) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  if (!settings?.telegramChatId) return
  const amount = deal.commissionAmount ? `${deal.commissionAmount.toLocaleString('ru-RU')}₽` : '—'
  await sendTelegramMessage(settings.telegramChatId, `🎉 Сделка закрыта: ${deal.title}, комиссия ${amount}`)
}

export async function noContactNotification(userId: string, client: { fullName: string; phone: string }) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  if (!settings?.telegramChatId) return
  await sendTelegramMessage(
    settings.telegramChatId,
    `⚠️ Клиент без контакта 3+ дня\n👤 ${client.fullName}\n📱 ${client.phone}\n🔴 Статус: горящий\n→ Позвонить сейчас`,
  )
}

export async function matchingReadyNotification(
  userId: string,
  property: { address: string },
  matchedClients: Array<{ fullName: string }>,
) {
  const settings = await prisma.userSettings.findUnique({ where: { userId } })
  if (!settings?.telegramChatId) return
  const names = matchedClients.slice(0, 5).map((c) => c.fullName).join(', ')
  const more = matchedClients.length > 5 ? ` и ещё ${matchedClients.length - 5}` : ''
  await sendTelegramMessage(
    settings.telegramChatId,
    `🏠 Объект подобран ${matchedClients.length} клиентам\n📍 ${property.address}\n👥 Клиенты: ${names}${more}\n→ Отправить подборку`,
  )
}

// ─── Bot webhook handler ─────────────────────────────────────────────────────

/**
 * @deprecated ADR-009 (2026-05-22): command delivery moved to polling bot.js.
 * Do not add new commands here. Push notifications (sendTelegramMessage) remain active.
 */
export async function handleBotWebhook(update: Record<string, unknown>) {
  const message = update.message as Record<string, unknown> | undefined
  if (!message) return

  const chat = message.chat as { id: number } | undefined
  const text = message.text as string | undefined
  if (!chat || !text) return

  const chatId = String(chat.id)
  const from = message.from as { username?: string; first_name?: string; last_name?: string } | undefined

  if (text.startsWith('/start')) {
    const token = text.trim().split(/\s+/)[1]

    if (token) {
      try {
        await linkChatByToken(token, {
          chatId,
          username: from?.username ?? null,
          firstName: from?.first_name ?? null,
          lastName: from?.last_name ?? null,
        })
        await sendTelegramMessage(
          chatId,
          `✅ Telegram успешно подключён к RieltCRM!\n\nТеперь вы будете получать уведомления о новых клиентах, показах и закрытых сделках.\n\nДоступные команды:\n/mydeals — активные сделки\n/stats — статистика за месяц\n/help — помощь`,
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (msg === 'TOKEN_EXPIRED') {
          await sendTelegramMessage(chatId, '⏰ Код привязки истёк. Создайте новый в настройках CRM.')
        } else {
          await sendTelegramMessage(chatId, '❌ Код привязки не найден или уже использован. Попробуйте снова в настройках CRM.')
        }
      }
      return
    }

    await sendTelegramMessage(
      chatId,
      `👋 Привет! Это бот RieltCRM.\n\nДля подключения перейдите в настройки CRM → Уведомления → Подключить Telegram и скопируйте команду привязки.\n\nДоступные команды:\n/mydeals — активные сделки\n/stats — статистика за месяц\n/help — помощь`,
    )
    return
  }

  if (text === '/mydeals') {
    try {
      const deals = await listActiveRentDealsForChat(chatId)
      if (!deals.length) {
        await sendTelegramMessage(chatId, '📋 Активных сделок нет.')
        return
      }
      const lines = deals.slice(0, 5).map((d, i) => `${i + 1}. ${d.title} — ${d.pipelineStage} (${d.clientName})`)
      await sendTelegramMessage(chatId, `📋 Ваши активные сделки:\n\n${lines.join('\n')}`)
    } catch {
      await sendTelegramMessage(chatId, '❌ Telegram не привязан к CRM. Используйте /start для подключения.')
    }
    return
  }

  if (text === '/stats') {
    try {
      const settings = await findSettingsByChatId(chatId)
      const now = new Date()
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

      const [dealsCount, closedCount, newClientsCount] = await Promise.all([
        prisma.deal.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
        prisma.deal.count({ where: { userId: settings.userId, closedAt: { gte: startOfMonth } } }),
        prisma.client.count({ where: { userId: settings.userId, createdAt: { gte: startOfMonth } } }),
      ])

      const month = now.toLocaleDateString('ru-RU', { month: 'long' })
      await sendTelegramMessage(
        chatId,
        `📊 Статистика за ${month}:\n\n🏠 Новых сделок: ${dealsCount}\n✅ Закрытых: ${closedCount}\n👤 Новых клиентов: ${newClientsCount}`,
      )
    } catch {
      await sendTelegramMessage(chatId, '❌ Telegram не привязан к CRM. Используйте /start для подключения.')
    }
    return
  }

  if (text.startsWith('/add_client')) {
    try {
      const settings = await findSettingsByChatId(chatId)
      const args = text.slice('/add_client'.length).trim()
      // Last token is phone, everything before is name
      const parts = args.split(/\s+/)
      if (parts.length < 2) {
        await sendTelegramMessage(chatId, '❌ Формат: /add_client Имя Фамилия +79001234567')
        return
      }
      const phone = parts[parts.length - 1]!
      const fullName = parts.slice(0, parts.length - 1).join(' ')
      if (!TELEGRAM_PHONE_RE.test(phone)) {
        await sendTelegramMessage(chatId, '❌ Телефон должен быть в формате +7 (999) 999-99-99\nПример: /add_client Иван Петров +79001234567')
        return
      }
      const client = await prisma.client.create({
        data: {
          userId: settings.userId,
          fullName,
          phone,
          email: `telegram-${Date.now()}@rieltcrm.local`,
          status: 'Hot',
          notes: 'Добавлен через Telegram-бот',
        },
      })
      await sendTelegramMessage(chatId, `✅ Клиент ${client.fullName} добавлен.\nСтатус: Горячий 🔥\nИщем подходящие объекты...`)
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (msg === 'TELEGRAM_NOT_LINKED') {
        await sendTelegramMessage(chatId, '❌ Telegram не привязан к CRM. Используйте /start для подключения.')
      } else {
        await sendTelegramMessage(chatId, '❌ Не удалось добавить клиента. Проверьте формат: /add_client Имя +79001234567')
      }
    }
    return
  }

  if (text === '/help') {
    await sendTelegramMessage(
      chatId,
      `ℹ️ Доступные команды:\n\n/start — приветствие и подключение\n/mydeals — список активных сделок (топ 5)\n/stats — статистика за текущий месяц\n/add_client Имя +7999... — добавить клиента\n/help — список команд\n\nПодключите Telegram в настройках CRM для получения уведомлений.`,
    )
  }
}

export async function getAiBalanceForChat(chatId: string) {
  const settings = await findSettingsByChatId(chatId)
  const balance = await getAiBalance(settings.userId)
  const periodEnd = balance.periodEnd
  const resetInDays = periodEnd
    ? Math.max(0, Math.ceil((new Date(periodEnd).getTime() - Date.now()) / 86_400_000))
    : 0
  return {
    monthlyLimit: balance.monthlyCreditsLimit,
    monthlyUsed: balance.monthlyCreditsUsed,
    monthlyRemaining: balance.monthlyCreditsRemaining,
    purchasedBalance: balance.purchasedCreditsBalance,
    totalAvailable: balance.totalCreditsAvailable,
    resetInDays,
    isAiBlocked: balance.isAiBlocked,
  }
}

// ── TELEGRAM-TEXT-TO-TASK-1 ───────────────────────────────────────────────────
// Standalone CRM task creation + safe client search for the bot, AFTER the user
// confirms a Draft Action. Both resolve chatId→userId server-side (chat must be
// linked) and reuse existing CRM services. RULES-BASED feature: NO provider call,
// NO AiUsageLedger row, NO token spend. (A future AI-powered parser MUST instead
// go through AI Runtime so it appears in Admin AI Finance with source=telegram.)

/** Mask a phone for safe display in the ambiguity picker: keep the last 4 digits. */
function maskPhoneForDisplay(phone: string | null | undefined): string | null {
  if (!phone) return null
  const digits = String(phone).replace(/\D/g, '')
  if (digits.length < 4) return '•••'
  const last4 = digits.slice(-4)
  return `${digits[0] === '7' || digits[0] === '8' ? '+7' : ''}•••••${last4}`
}

/** Create a standalone task from the bot (post-confirmation). clientId/dealId ownership is re-validated by tasks.service. */
export async function createTaskFromTelegram(input: {
  chatId: string
  title: string
  dueAt?: string | null
  clientId?: string | null
  dealId?: string | null
  description?: string | null
}) {
  const settings = await findSettingsByChatId(input.chatId)
  return tasksService.createTask(settings.userId, {
    title: input.title,
    dueAt: input.dueAt ?? null,
    clientId: input.clientId ?? null,
    dealId: input.dealId ?? null,
    description: input.description ?? null,
  })
}

/** Safe client name search for confident/ambiguous linking. Minimal masked fields only. */
export async function searchClientsForChat(chatId: string, query: string) {
  const settings = await findSettingsByChatId(chatId)
  const q = (query || '').trim()
  if (q.length < 2) return []

  type ClientHit = { id: string; fullName: string; phoneMasked: string | null }

  // AI-LEAD-PHONE-NORMALIZED-DEDUPE-1 — when the query is a Russian phone, match it
  // against the user's stored phones by NORMALIZED form FIRST (format-agnostic:
  // +7/8/7/10-digit/spaces all collapse to one canonical key). The bot only ever sees
  // MASKED phones, so this normalization must live here, where the raw phones live.
  // Strictly user-scoped (where.userId) → never returns another user's clients.
  // Deterministic; no provider/ledger. Falls back to the name/substring search below.
  let phoneMatches: ClientHit[] = []
  if (normalizeRuPhone(q)) {
    const owned = await prisma.client.findMany({
      where: { userId: settings.userId },
      select: { id: true, fullName: true, phone: true },
      take: 1000,
    })
    phoneMatches = matchClientsByNormalizedPhone(owned, q).map((c) => ({
      id: c.id,
      fullName: c.fullName,
      phoneMasked: maskPhoneForDisplay(c.phone),
    }))
  }

  const { data } = await clientsService.listClients({
    userId: settings.userId,
    page: 1,
    limit: 6,
    search: q,
    sortBy: 'fullName',
    sortOrder: 'asc',
  })
  const base: ClientHit[] = (data as Array<{ id: string; fullName: string; phone: string | null }>).map((c) => ({
    id: c.id,
    fullName: c.fullName,
    phoneMasked: maskPhoneForDisplay(c.phone),
  }))

  // Normalized phone matches first (highest priority — phone beats name), then the
  // existing name/substring results; deduped by id, capped at 6 (unchanged contract).
  const seen = new Set<string>()
  const merged: ClientHit[] = []
  for (const c of [...phoneMatches, ...base]) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    merged.push(c)
    if (merged.length >= 6) break
  }
  return merged
}

// TELEGRAM-CREATE-SHOWING-1 — safe deal search (by client name) for resolving the
// deal a showing attaches to. Read-only; minimal masked fields; scoped to ACTIVE
// RENT deals (the showing write path schedule_showing advances the rent stage, so
// only rent deals are valid targets). chatId→userId resolved + userId-scoped via
// listDeals. No provider, no ledger.
export async function searchDealsForChat(chatId: string, query: string) {
  const settings = await findSettingsByChatId(chatId)
  const q = (query || '').trim().toLowerCase()
  const active = (await dealsService.listDeals(settings.userId)).filter(
    (deal) => deal.dealType === 'rent' && deal.pipelineStage !== 'move_in' && deal.pipelineStage !== 'rejected',
  )
  const matched = q.length >= 2 ? active.filter((d) => (d.client?.fullName ?? '').toLowerCase().includes(q)) : active
  return matched.slice(0, 6).map((deal) => {
    const client = deal.client?.fullName ?? 'Клиент'
    const property = deal.property?.address ?? null
    return { id: deal.id, label: property ? `${client} · ${property}` : client }
  })
}

// BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — READ-ONLY, bot-scoped data for property matching.
// chatId→userId is resolved here (never trusted from the request) and every query is filtered by
// userId (strict tenant scoping). No writes, no secrets (phones are masked), no schema change.

function summarizeNotes(notes: string | null | undefined): string | null {
  const t = (notes || '').replace(/\s+/g, ' ').trim()
  return t ? t.slice(0, 200) : null
}

// Compact ruble price label (+ "/мес" for rent). Local to keep the bot endpoints self-contained.
function formatPriceLabel(price: number | null | undefined, isRent: boolean): string | null {
  if (price == null || !Number.isFinite(price)) return null
  let base: string
  if (price >= 1e6) {
    const m = price / 1e6
    base = `${Number.isInteger(m) ? m : Number(m.toFixed(1))} млн ₽`
  } else if (price >= 1e3) {
    base = `${Math.round(price / 1e3)} тыс ₽`
  } else {
    base = `${Math.round(price)} ₽`
  }
  return isRent ? `${base}/мес` : base
}

/**
 * Compact client matching context for the bot. Client preferences are sparse in the schema
 * (budget/status/notes), so we enrich with the client's most recent deal (dealType/budget/title)
 * — strictly userId+clientId scoped. Returns null if the client is not owned by this chat's user.
 */
export async function getClientContextForChat(chatId: string, clientId: string) {
  const settings = await findSettingsByChatId(chatId)
  const client = await prisma.client.findFirst({
    where: { id: clientId, userId: settings.userId },
    select: { id: true, fullName: true, phone: true, status: true, budget: true, notes: true },
  })
  if (!client) return null
  const deal = await prisma.deal.findFirst({
    where: { userId: settings.userId, clientId },
    orderBy: { updatedAt: 'desc' },
    select: { dealType: true, budget: true, notes: true, title: true, stage: true },
  })
  const dealType = deal ? (deal.dealType === 'rent' ? 'rent' : 'sale') : null
  return {
    id: client.id,
    fullName: client.fullName,
    phoneMasked: maskPhoneForDisplay(client.phone),
    status: client.status ?? null,
    budget: client.budget ?? deal?.budget ?? null,
    dealType,
    request: deal?.title ?? null,
    stage: deal?.stage ?? null,
    notesSummary: summarizeNotes(client.notes ?? deal?.notes),
  }
}

/**
 * Compact, userId-scoped list of ACTIVE properties for bot-side matching. Maps the Property schema
 * to a compact card the ranking engine understands. `listingCategory === 'rent'` → dealType 'rent'
 * (else 'sale'); rooms → a `студия`/`N-комн` propertyType hint. Read-only; no secrets.
 */
export async function searchPropertiesForChat(chatId: string, query: string, limit = 30) {
  const settings = await findSettingsByChatId(chatId)
  const cap = Math.min(50, Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 30))
  const q = (query || '').trim()
  const rows = await prisma.property.findMany({
    where: {
      userId: settings.userId,
      status: 'active',
      ...(q.length >= 2 ? { OR: [{ title: { contains: q } }, { address: { contains: q } }] } : {}),
    },
    orderBy: { updatedAt: 'desc' },
    take: cap,
    select: {
      id: true, title: true, type: true, address: true, price: true, area: true,
      rooms: true, floor: true, status: true, listingCategory: true, description: true,
    },
  })
  return rows.map((p) => {
    const dealType = p.listingCategory === 'rent' ? 'rent' : 'sale'
    const propertyType = p.rooms == null ? null : p.rooms === 0 ? 'студия' : `${p.rooms}-комн`
    return {
      id: p.id,
      title: p.title,
      location: p.address ?? null,
      dealType,
      category: p.type ?? null,
      propertyType,
      rooms: p.rooms ?? null,
      area: p.area ?? null,
      price: p.price ?? null,
      priceLabel: formatPriceLabel(p.price, dealType === 'rent'),
      floor: p.floor ?? null,
      status: p.status ?? null,
      notes: summarizeNotes(p.description),
    }
  })
}

// TELEGRAM-ADD-NOTE-1 — append a note to an OWNED client/deal AFTER a confirmed
// Draft Action. chatId→userId resolved here (never trusted from the request);
// ownership enforced by getClient/getDeal (they filter by userId). Appends to the
// existing notes field — no new Note model / migration. No provider/ledger/tokens.
function appendNote(existing: string | null | undefined, addition: string) {
  const prev = (existing || '').trim()
  const next = addition.trim()
  return prev ? `${prev}\n${next}` : next
}

export async function addNoteFromTelegram(input: {
  chatId: string
  entityType: 'client' | 'deal'
  entityId: string
  noteText: string
}) {
  const settings = await findSettingsByChatId(input.chatId)
  const note = input.noteText.trim().slice(0, 2000)
  if (input.entityType === 'client') {
    const client = (await clientsService.getClient(input.entityId, settings.userId)) as { fullName?: string; notes?: string | null }
    const updated = (await clientsService.updateClient(input.entityId, settings.userId, {
      notes: appendNote(client.notes, note),
    })) as { fullName?: string }
    return { entityType: 'client' as const, id: input.entityId, name: updated.fullName ?? client.fullName ?? null }
  }
  const deal = (await dealsService.getDeal(input.entityId, settings.userId)) as { title?: string; notes?: string | null }
  const updated = (await dealsService.updateDeal(input.entityId, settings.userId, {
    notes: appendNote(deal.notes, note),
  })) as { title?: string }
  return { entityType: 'deal' as const, id: input.entityId, name: updated.title ?? deal.title ?? null }
}

// AI-DEAL-UPDATE-FLOW-1 — apply a SAFE, whitelisted update to an OWNED deal AFTER a
// confirmed Draft Action. chatId→userId resolved here (never trusted from the request);
// ownership enforced by dealsService (fetchDeal filters by userId → a foreign/unknown
// dealId throws NOT_FOUND). ONLY three safe operations are exposed: budget (structured
// column), an appended note (preference/district, never overwrites), and the validated
// rent `reject` stage. Nothing else is touched. No schema invented, no provider/ledger/tokens.
export async function updateDealFromTelegram(input: {
  chatId: string
  dealId: string
  budget?: number | null
  noteAppend?: string | null
  refuse?: boolean
  reason?: string | null
}) {
  const settings = await findSettingsByChatId(input.chatId)

  // Refusal → the validated rent reject stage (rejected/cancelled + activity), ownership-checked.
  if (input.refuse) {
    const deal = (await dealsService.performRentAction(input.dealId, settings.userId, {
      action: 'reject',
      scheduledAt: null,
      notes: 'Действие из Telegram-бота',
      reason: input.reason && input.reason.trim() ? input.reason.trim().slice(0, 500) : 'Отказ из Telegram-бота',
    })) as { title?: string }
    return { id: input.dealId, title: deal.title ?? null, applied: ['refuse'] as string[] }
  }

  const updates: DealUpdateInput = {}
  const applied: string[] = []
  if (typeof input.budget === 'number' && Number.isFinite(input.budget) && input.budget > 0) {
    updates.amount = Math.round(input.budget)
    applied.push('budget')
  }
  if (input.noteAppend && input.noteAppend.trim()) {
    const current = (await dealsService.getDeal(input.dealId, settings.userId)) as { notes?: string | null }
    updates.notes = appendNote(current.notes, input.noteAppend.trim().slice(0, 500))
    applied.push('note')
  }
  if (applied.length === 0) throw new Error('no_deal_updates')

  const deal = (await dealsService.updateDeal(input.dealId, settings.userId, updates)) as { title?: string }
  return { id: input.dealId, title: deal.title ?? null, applied }
}

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — apply SAFE structured updates to an OWNED
// client AFTER a confirmed Draft Action. chatId→userId resolved here (never
// trusted from the request); ownership enforced by getClient (filters by userId).
// Only the existing Client columns are touched (phone/budget/status); anything
// else folds into an appended note — no schema invented, no migration. No
// provider/ledger/tokens.
const TELEGRAM_CLIENT_STATUSES = ['Hot', 'Warm', 'Cold', 'Closed'] as const
type TelegramClientStatus = (typeof TELEGRAM_CLIENT_STATUSES)[number]

export async function updateClientFromTelegram(input: {
  chatId: string
  clientId: string
  updates: { phone?: string; budget?: number | null; status?: string; noteText?: string }
}) {
  const settings = await findSettingsByChatId(input.chatId)
  const client = (await clientsService.getClient(input.clientId, settings.userId)) as { fullName?: string; status?: string; budget?: number | null; notes?: string | null }
  const u = input.updates || {}
  const data: { phone?: string; budget?: number | null; status?: TelegramClientStatus; notes?: string | null } = {}
  if (u.phone) data.phone = String(u.phone)
  if (u.budget !== undefined && u.budget !== null) {
    const n = Number(u.budget)
    if (!Number.isNaN(n)) data.budget = n
  }
  if (u.status) {
    if (!TELEGRAM_CLIENT_STATUSES.includes(u.status as TelegramClientStatus)) throw new Error('STATUS_INVALID')
    data.status = u.status as TelegramClientStatus
  }
  if (u.noteText && u.noteText.trim()) data.notes = appendNote(client.notes, u.noteText.trim().slice(0, 2000))
  if (Object.keys(data).length === 0) throw new Error('NO_UPDATES')
  const updated = (await clientsService.updateClient(input.clientId, settings.userId, data)) as { fullName?: string; status?: string; budget?: number | null }
  return {
    id: input.clientId,
    fullName: updated.fullName ?? client.fullName ?? null,
    status: updated.status ?? null,
    budget: updated.budget ?? null,
  }
}
