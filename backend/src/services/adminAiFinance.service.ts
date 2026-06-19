import { Prisma } from '@prisma/client'
import prisma from '../utils/prisma'

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

export interface AiFinanceFilters {
  from?: string
  to?: string
  userId?: string
  model?: string
  status?: string
}

export interface AiFinanceSummary {
  totalRequests: number
  successCount: number
  fallbackCount: number
  errorCount: number
  totalInputTokens: number
  totalOutputTokens: number
  totalProviderCostUsd: number
  totalProviderCostRub: number
  totalCoinsCharged: number
  avgCostRubPerSuccess: number
  avgDurationMs: number
  estimatedRevenueRubFromCoins: number
  grossMarginRub: number
  grossMarginPercent: number
  coinSellPriceRub: number
}

export interface AiFinanceUsageRow {
  id: string
  createdAt: Date
  userId: string
  userEmail: string | null
  userName: string | null
  userCompany: string | null
  actionType: string | null
  relatedEntityType: string | null
  /** Human display label for the "ДЕЙСТВИЕ" column — distinguishes enrichment/assistant/etc. */
  actionLabel: string
  provider: string | null
  model: string | null
  inputTokens: number | null
  outputTokens: number | null
  cachedInputTokens: number | null
  providerCostUsd: number | null
  providerCostRub: number | null
  durationMs: number | null
  callStatus: string | null
  creditsDelta: number
  creditsBalanceAfter: number | null
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers — exported for tests
// ─────────────────────────────────────────────────────────────────────────────

export function buildWhere(filters: AiFinanceFilters): Prisma.AiUsageLedgerWhereInput {
  const where: Prisma.AiUsageLedgerWhereInput = { type: 'usage' }

  if (filters.from || filters.to) {
    where.createdAt = {
      ...(filters.from ? { gte: new Date(filters.from) } : {}),
      ...(filters.to ? { lte: new Date(filters.to + 'T23:59:59.999Z') } : {}),
    }
  }

  if (filters.userId) where.userId = filters.userId
  if (filters.model) where.model = filters.model
  if (filters.status) where.callStatus = filters.status

  return where
}

// AI-COINS-DEBIT-AND-ENRICHMENT-LABEL-AUDIT-1 — the ledger reuses the `lead_parsing` operationType
// for several Telegram AI features (no new Prisma enum / no migration). The admin "ДЕЙСТВИЕ" column
// must still distinguish them, so derive a display label from relatedEntityType first, then fall back
// to a friendly actionType label, then the raw actionType.
const RELATED_ENTITY_ACTION_LABELS: Record<string, string> = {
  telegram_lead_enrichment: 'AI-рекомендации по лиду',
  telegram_ai_assistant: 'Telegram AI-ассистент',
  telegram_property_parse: 'AI-разбор объекта',
  telegram_intent_classification: 'Классификация заявки',
  telegram_voice: 'Голосовой разбор',
}
const ACTION_TYPE_LABELS: Record<string, string> = {
  lead_parsing: 'Разбор лида',
  voice_transcription: 'Голосовой разбор',
}

export function actionDisplayLabel(actionType: string | null, relatedEntityType: string | null): string {
  if (relatedEntityType && RELATED_ENTITY_ACTION_LABELS[relatedEntityType]) {
    return RELATED_ENTITY_ACTION_LABELS[relatedEntityType]
  }
  if (actionType && ACTION_TYPE_LABELS[actionType]) return ACTION_TYPE_LABELS[actionType]
  return actionType ?? '—'
}

export function csvEscape(val: unknown): string {
  if (val == null) return ''
  const str = String(val)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

export function buildCsvRow(row: AiFinanceUsageRow): string {
  return CSV_HEADERS.map((h) => csvEscape(row[h as keyof AiFinanceUsageRow])).join(',')
}

export const CSV_HEADERS = [
  'id', 'createdAt', 'userId', 'userEmail', 'userName',
  'actionType', 'relatedEntityType', 'actionLabel', 'provider', 'model',
  'inputTokens', 'outputTokens', 'cachedInputTokens',
  'providerCostUsd', 'providerCostRub', 'durationMs', 'callStatus',
  'creditsDelta', 'creditsBalanceAfter',
] as const

// ─────────────────────────────────────────────────────────────────────────────
// User enrichment — second query by unique userId set, no Prisma relation
// ─────────────────────────────────────────────────────────────────────────────

interface UserInfo {
  id: string
  email: string
  fullName: string
  companyName: string | null
}

async function fetchUserMap(userIds: string[]): Promise<Map<string, UserInfo>> {
  if (userIds.length === 0) return new Map()
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, email: true, fullName: true, companyName: true },
  })
  return new Map(users.map((u) => [u.id, u]))
}

// ─────────────────────────────────────────────────────────────────────────────
// Row serializer — converts Prisma Decimal to plain number, merges user info
// ─────────────────────────────────────────────────────────────────────────────

function serializeRow(
  row: {
    id: string
    createdAt: Date
    userId: string
    actionType: string | null
    relatedEntityType: string | null
    provider: string | null
    model: string | null
    inputTokens: number | null
    outputTokens: number | null
    cachedInputTokens: number | null
    providerCostUsd: Prisma.Decimal | null
    providerCostRub: Prisma.Decimal | null
    durationMs: number | null
    callStatus: string | null
    creditsDelta: number
    creditsBalanceAfter: number | null
  },
  userMap: Map<string, UserInfo>,
): AiFinanceUsageRow {
  const userInfo = userMap.get(row.userId)
  return {
    ...row,
    actionLabel: actionDisplayLabel(row.actionType, row.relatedEntityType),
    providerCostUsd: row.providerCostUsd != null ? Number(row.providerCostUsd) : null,
    providerCostRub: row.providerCostRub != null ? Number(row.providerCostRub) : null,
    userEmail: userInfo?.email ?? null,
    userName: userInfo?.fullName ?? null,
    userCompany: userInfo?.companyName ?? null,
  }
}

const ROW_SELECT = {
  id: true,
  createdAt: true,
  userId: true,
  actionType: true,
  relatedEntityType: true,
  provider: true,
  model: true,
  inputTokens: true,
  outputTokens: true,
  cachedInputTokens: true,
  providerCostUsd: true,
  providerCostRub: true,
  durationMs: true,
  callStatus: true,
  creditsDelta: true,
  creditsBalanceAfter: true,
} as const

// ─────────────────────────────────────────────────────────────────────────────
// Summary
// ─────────────────────────────────────────────────────────────────────────────

export async function getAiFinanceSummary(filters: AiFinanceFilters): Promise<AiFinanceSummary> {
  const where = buildWhere(filters)
  const coinSellPriceRub = Number(process.env.AI_COIN_SELL_PRICE_RUB ?? '1')

  const [agg, successCount, fallbackCount, errorCount] = await Promise.all([
    prisma.aiUsageLedger.aggregate({
      where,
      _sum: {
        inputTokens: true,
        outputTokens: true,
        providerCostUsd: true,
        providerCostRub: true,
        creditsDelta: true,
        durationMs: true,
      },
      _count: { id: true },
      _avg: { durationMs: true },
    }),
    prisma.aiUsageLedger.count({ where: { ...where, callStatus: 'success' } }),
    prisma.aiUsageLedger.count({ where: { ...where, callStatus: 'fallback' } }),
    prisma.aiUsageLedger.count({ where: { ...where, callStatus: 'error' } }),
  ])

  const totalRequests = agg._count.id
  const totalInputTokens = agg._sum.inputTokens ?? 0
  const totalOutputTokens = agg._sum.outputTokens ?? 0
  const totalProviderCostUsd = Number(agg._sum.providerCostUsd ?? 0)
  const totalProviderCostRub = Number(agg._sum.providerCostRub ?? 0)
  const totalCoinsCharged = Math.abs(agg._sum.creditsDelta ?? 0)
  const avgDurationMs = Math.round(agg._avg.durationMs ?? 0)

  const avgCostRubPerSuccess = successCount > 0 ? totalProviderCostRub / successCount : 0
  const estimatedRevenueRubFromCoins = totalCoinsCharged * coinSellPriceRub
  const grossMarginRub = estimatedRevenueRubFromCoins - totalProviderCostRub
  const grossMarginPercent = estimatedRevenueRubFromCoins > 0
    ? (grossMarginRub / estimatedRevenueRubFromCoins) * 100
    : 0

  return {
    totalRequests,
    successCount,
    fallbackCount,
    errorCount,
    totalInputTokens,
    totalOutputTokens,
    totalProviderCostUsd,
    totalProviderCostRub,
    totalCoinsCharged,
    avgCostRubPerSuccess,
    avgDurationMs,
    estimatedRevenueRubFromCoins,
    grossMarginRub,
    grossMarginPercent,
    coinSellPriceRub,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Usage table (paginated)
// ─────────────────────────────────────────────────────────────────────────────

export async function getAiFinanceUsage(
  filters: AiFinanceFilters & { page?: number; pageSize?: number },
): Promise<{ items: AiFinanceUsageRow[]; total: number; page: number; pageSize: number; totalPages: number }> {
  const where = buildWhere(filters)
  const page = Math.max(1, filters.page ?? 1)
  const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 50))

  const [total, rows] = await Promise.all([
    prisma.aiUsageLedger.count({ where }),
    prisma.aiUsageLedger.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: ROW_SELECT,
    }),
  ])

  const userIds = [...new Set(rows.map((r) => r.userId))]
  const userMap = await fetchUserMap(userIds)

  return {
    items: rows.map((r) => serializeRow(r, userMap)),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV export (no prompts, no secrets)
// ─────────────────────────────────────────────────────────────────────────────

export async function getAiFinanceCsvRows(filters: AiFinanceFilters): Promise<AiFinanceUsageRow[]> {
  const where = buildWhere(filters)

  const rows = await prisma.aiUsageLedger.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 10_000,
    select: ROW_SELECT,
  })

  const userIds = [...new Set(rows.map((r) => r.userId))]
  const userMap = await fetchUserMap(userIds)

  return rows.map((r) => serializeRow(r, userMap))
}

export function buildCsvContent(rows: AiFinanceUsageRow[]): string {
  const lines = [CSV_HEADERS.join(','), ...rows.map(buildCsvRow)]
  return lines.join('\n')
}
