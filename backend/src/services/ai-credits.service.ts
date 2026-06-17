import { PrismaClient, Prisma } from '@prisma/client'
import { auditLogFireAndForget } from './audit-log.service'
import { logger } from '../utils/logger'

const prisma = new PrismaClient()

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

export const PLAN_MONTHLY_CREDITS: Record<string, number> = {
  free: 0,
  trial: 100,
  pro: 250,
  business: 1000,
}

// Credit cost per action type. Used in checkAiBalance and spendAiCredits.
// Canonical names written to AiUsageLedger.actionType — keep stable, admin ledger depends on them.
export const ACTION_CREDIT_COSTS: Record<string, number> = {
  // ── Text lead parsing (direct + forwarded, AI and fallback paths) ──────────
  lead_parsing: 1,
  // ── Telegram voice transcription (VOICE-AI-USAGE-LEDGER-1) — preview-only ingest;
  //    recorded for finance visibility. Distinct from voice_lead_parse (future: voice→lead). ─
  voice_transcription: 1,
  // ── Future actions (not yet implemented) ─────────────────────────────────
  screenshot_lead_parse: 3,
  voice_lead_parse: 2,
  document_lead_parse: 5,
  next_action: 1,
  message_draft: 2,
  daily_summary: 3,
  object_matching: 3,
  pipeline_analysis: 5,
  weekly_report: 5,
}

const DEFAULT_ACTION_COST = 1

// ─────────────────────────────────────────────────────────────────────────────
// Custom errors
// ─────────────────────────────────────────────────────────────────────────────

export class InsufficientCreditsError extends Error {
  constructor(
    public readonly balance: number,
    public readonly cost: number,
  ) {
    super(`Insufficient AI credits: need ${cost}, have ${balance}`)
    this.name = 'InsufficientCreditsError'
  }
}

export class AiBlockedError extends Error {
  constructor(public readonly userId: string) {
    super(`AI is blocked for user ${userId}`)
    this.name = 'AiBlockedError'
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers — no DB, fully testable
// ─────────────────────────────────────────────────────────────────────────────

export function getActionCreditCost(actionType: string): number {
  return ACTION_CREDIT_COSTS[actionType] ?? DEFAULT_ACTION_COST
}

export interface SpendBreakdown {
  fromMonthly: number
  fromPurchased: number
  total: number
}

/**
 * Calculates how many credits to take from each bucket.
 * Monthly credits are spent first. Returns null if total is insufficient.
 */
export function calculateSpendBreakdown(
  monthlyRemaining: number,
  purchasedBalance: number,
  cost: number,
): SpendBreakdown | null {
  const totalAvailable = monthlyRemaining + purchasedBalance
  if (totalAvailable < cost) return null

  const fromMonthly = Math.min(monthlyRemaining, cost)
  const fromPurchased = cost - fromMonthly

  return { fromMonthly, fromPurchased, total: cost }
}

export interface AccountSnapshot {
  monthlyCreditsLimit: number
  monthlyCreditsUsed: number
  purchasedCreditsBalance: number
  isAiBlocked: boolean
}

export interface BalanceCheckResult {
  allowed: boolean
  reason?: 'no_account' | 'ai_blocked' | 'insufficient_credits'
  balance: number
}

/**
 * Pure check of whether a spend is possible given a snapshot.
 * Exported for unit testing without DB dependency.
 */
export function checkBalanceSufficiency(
  account: AccountSnapshot | null,
  cost: number,
): BalanceCheckResult {
  if (!account) return { allowed: false, reason: 'no_account', balance: 0 }
  if (account.isAiBlocked) return { allowed: false, reason: 'ai_blocked', balance: 0 }

  const monthlyRemaining = Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed)
  const total = monthlyRemaining + account.purchasedCreditsBalance

  if (total < cost) return { allowed: false, reason: 'insufficient_credits', balance: total }

  return { allowed: true, balance: total }
}

function currentPeriodBounds(): { periodStart: Date; periodEnd: Date } {
  const now = new Date()
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return { periodStart, periodEnd }
}

// ─────────────────────────────────────────────────────────────────────────────
// Balance query
// ─────────────────────────────────────────────────────────────────────────────

export interface AiBalanceResult {
  monthlyCreditsLimit: number
  monthlyCreditsUsed: number
  monthlyCreditsRemaining: number
  purchasedCreditsBalance: number
  totalCreditsAvailable: number
  periodStart: Date | null
  periodEnd: Date | null
  isAiBlocked: boolean
  plan: string
}

export async function getAiBalance(userId: string): Promise<AiBalanceResult> {
  const account = await prisma.aiCreditAccount.findUnique({ where: { userId } })

  if (!account) {
    return {
      monthlyCreditsLimit: 0,
      monthlyCreditsUsed: 0,
      monthlyCreditsRemaining: 0,
      purchasedCreditsBalance: 0,
      totalCreditsAvailable: 0,
      periodStart: null,
      periodEnd: null,
      isAiBlocked: false,
      plan: 'free',
    }
  }

  const monthlyCreditsRemaining = Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed)

  return {
    monthlyCreditsLimit: account.monthlyCreditsLimit,
    monthlyCreditsUsed: account.monthlyCreditsUsed,
    monthlyCreditsRemaining,
    purchasedCreditsBalance: account.purchasedCreditsBalance,
    totalCreditsAvailable: monthlyCreditsRemaining + account.purchasedCreditsBalance,
    periodStart: account.periodStart,
    periodEnd: account.periodEnd,
    isAiBlocked: account.isAiBlocked,
    plan: account.plan,
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Account management
// ─────────────────────────────────────────────────────────────────────────────

export async function ensureAiCreditAccount(
  userId: string,
  plan = 'free',
): Promise<{ id: string; userId: string; plan: string; monthlyCreditsLimit: number }> {
  const existing = await prisma.aiCreditAccount.findUnique({ where: { userId } })
  if (existing) return existing

  const monthlyCreditsLimit = PLAN_MONTHLY_CREDITS[plan] ?? 0
  const { periodStart, periodEnd } = currentPeriodBounds()

  const account = await prisma.aiCreditAccount.create({
    data: {
      userId,
      plan,
      monthlyCreditsLimit,
      monthlyCreditsUsed: 0,
      purchasedCreditsBalance: 0,
      periodStart,
      periodEnd,
      isAiBlocked: false,
    },
  })

  if (monthlyCreditsLimit > 0) {
    await prisma.aiUsageLedger.create({
      data: {
        userId,
        accountId: account.id,
        type: 'monthly_grant',
        creditsDelta: monthlyCreditsLimit,
        creditsBalanceAfter: monthlyCreditsLimit,
        metadata: {
          plan,
          period: periodStart.toISOString().slice(0, 7),
        } as unknown as Prisma.InputJsonValue,
      },
    })

    auditLogFireAndForget({
      eventType: 'ai.credit.monthly_grant',
      category: 'ai',
      actorUserId: userId,
      entityType: 'ai_credit_account',
      entityId: account.id,
      metadata: { plan, credits: monthlyCreditsLimit },
    })
  }

  return account
}

// ─────────────────────────────────────────────────────────────────────────────
// Balance check (async, reads DB)
// ─────────────────────────────────────────────────────────────────────────────

export async function checkAiBalance(
  userId: string,
  actionType: string,
): Promise<BalanceCheckResult & { cost: number }> {
  const cost = getActionCreditCost(actionType)
  const account = await prisma.aiCreditAccount.findUnique({ where: { userId } })
  const result = checkBalanceSufficiency(account, cost)
  return { ...result, cost }
}

// ─────────────────────────────────────────────────────────────────────────────
// VOICE-AI-USAGE-LEDGER-1 — record a Telegram voice transcription attempt
// ─────────────────────────────────────────────────────────────────────────────
//
// Writes ONE ai_usage_ledger row per attempt (success or failure) purely for finance
// VISIBILITY — unlike spendAiCredits this NEVER throws and does NOT mutate the credit
// balance (voice v1 is preview-only; no enforcement yet). The row is recorded under the
// usage ledger type so it shows up in admin AI-finance summary/usage/CSV automatically
// (admin buildWhere filters only on that type). Never stores the raw
// transcript or audio — only sizes/length and a safe error class.

export interface VoiceTranscriptionUsage {
  userId: string
  callStatus: 'success' | 'error'
  provider?: string
  model?: string
  durationMs?: number
  audioBytes?: number
  transcriptChars?: number
  providerCostUsd?: number
  providerCostRub?: number
  costEstimated?: boolean
  errorClass?: string
  telegramMessageId?: string | number
}

interface VoiceUsageDeps {
  prisma?: Pick<PrismaClient, 'aiUsageLedger' | 'aiCreditAccount'>
}

export async function recordVoiceTranscriptionUsage(
  usage: VoiceTranscriptionUsage,
  deps: VoiceUsageDeps = {},
): Promise<string | null> {
  const db = deps.prisma ?? prisma
  try {
    const account = await db.aiCreditAccount.findUnique({ where: { userId: usage.userId } })
    // Nominal credit cost recorded for reporting only (balance is NOT decremented in v1).
    const nominalCost = usage.callStatus === 'success' ? getActionCreditCost('voice_transcription') : 0
    const ledger = await db.aiUsageLedger.create({
      data: {
        userId: usage.userId,
        accountId: account?.id ?? null,
        type: 'usage',
        actionType: 'voice_transcription',
        creditsDelta: nominalCost > 0 ? -nominalCost : 0,
        creditsBalanceAfter: null,
        provider: usage.provider ?? null,
        model: usage.model ?? null,
        inputTokens: usage.audioBytes ?? null, // audio size (bytes) as the input-size proxy
        outputTokens: usage.transcriptChars ?? null, // transcript length as the output-size proxy
        providerCostUsd: usage.providerCostUsd != null ? new Prisma.Decimal(usage.providerCostUsd) : null,
        providerCostRub: usage.providerCostRub != null ? new Prisma.Decimal(usage.providerCostRub) : null,
        durationMs: usage.durationMs ?? null,
        callStatus: usage.callStatus,
        relatedEntityType: 'telegram_voice',
        relatedEntityId: usage.telegramMessageId != null ? String(usage.telegramMessageId) : null,
        metadata: {
          source: 'telegram_voice',
          costEstimated: usage.costEstimated ?? null,
          errorClass: usage.errorClass ?? null,
        } as unknown as Prisma.InputJsonValue,
      },
    })
    return ledger.id
  } catch (err) {
    // Accounting must NEVER break the user-facing transcription. Log a safe message + swallow.
    logger.error('[voice-usage] failed to record ledger row', (err as Error).message)
    return null
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Spend credits (atomic)
// ─────────────────────────────────────────────────────────────────────────────

export interface SpendOptions {
  provider?: string
  model?: string
  inputTokens?: number
  outputTokens?: number
  cachedInputTokens?: number
  providerCostUsd?: number
  providerCostRub?: number
  durationMs?: number
  callStatus?: 'success' | 'fallback' | 'error'
  relatedEntityType?: string
  relatedEntityId?: string
}

export interface SpendResult {
  ledgerId: string
  creditsSpent: number
  fromMonthly: number
  fromPurchased: number
  balanceAfter: number
}

export async function spendAiCredits(
  userId: string,
  actionType: string,
  options: SpendOptions = {},
): Promise<SpendResult> {
  const cost = getActionCreditCost(actionType)

  // Read account state — fast path before entering transaction
  const account = await prisma.aiCreditAccount.findUnique({ where: { userId } })

  if (!account) throw new Error(`No AI credit account for user ${userId}`)
  if (account.isAiBlocked) throw new AiBlockedError(userId)

  const monthlyRemaining = Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed)
  const breakdown = calculateSpendBreakdown(monthlyRemaining, account.purchasedCreditsBalance, cost)

  if (!breakdown) {
    throw new InsufficientCreditsError(monthlyRemaining + account.purchasedCreditsBalance, cost)
  }

  const { fromMonthly, fromPurchased } = breakdown
  const balanceAfter = monthlyRemaining - fromMonthly + (account.purchasedCreditsBalance - fromPurchased)

  // Atomic: conditional updateMany prevents double-spend if concurrent request changed balances
  const { ledgerId } = await prisma.$transaction(async (tx) => {
    const updated = await tx.aiCreditAccount.updateMany({
      where: {
        userId,
        isAiBlocked: false,
        // Ensures monthly limit is not exceeded even if account was updated concurrently
        monthlyCreditsUsed: { lte: account.monthlyCreditsLimit - fromMonthly },
        // Ensures purchased balance is still sufficient
        purchasedCreditsBalance: { gte: fromPurchased },
      },
      data: {
        monthlyCreditsUsed: { increment: fromMonthly },
        purchasedCreditsBalance: { decrement: fromPurchased },
      },
    })

    if (updated.count === 0) {
      throw new InsufficientCreditsError(0, cost)
    }

    const ledger = await tx.aiUsageLedger.create({
      data: {
        userId,
        accountId: account.id,
        type: 'usage',
        actionType,
        creditsDelta: -cost,
        creditsBalanceAfter: balanceAfter,
        provider: options.provider ?? null,
        model: options.model ?? null,
        inputTokens: options.inputTokens ?? null,
        outputTokens: options.outputTokens ?? null,
        cachedInputTokens: options.cachedInputTokens ?? null,
        providerCostUsd: options.providerCostUsd != null
          ? new Prisma.Decimal(options.providerCostUsd)
          : null,
        providerCostRub: options.providerCostRub != null
          ? new Prisma.Decimal(options.providerCostRub)
          : null,
        durationMs: options.durationMs ?? null,
        callStatus: options.callStatus ?? null,
        relatedEntityType: options.relatedEntityType ?? null,
        relatedEntityId: options.relatedEntityId ?? null,
        metadata: { actionType, fromMonthly, fromPurchased } as unknown as Prisma.InputJsonValue,
      },
    })

    return { ledgerId: ledger.id }
  })

  auditLogFireAndForget({
    eventType: 'ai.credit.spend',
    category: 'ai',
    actorUserId: userId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: {
      actionType,
      cost,
      fromMonthly,
      fromPurchased,
      balanceAfter,
      model: options.model,
    },
  })

  return { ledgerId, creditsSpent: cost, fromMonthly, fromPurchased, balanceAfter }
}

// ─────────────────────────────────────────────────────────────────────────────
// Grant monthly credits (called on subscription renewal)
// ─────────────────────────────────────────────────────────────────────────────

export async function grantMonthlyCredits(
  userId: string,
  plan: string,
  periodStart: Date,
  periodEnd: Date,
): Promise<void> {
  const monthlyCreditsLimit = PLAN_MONTHLY_CREDITS[plan] ?? 0

  const account = await prisma.$transaction(async (tx) => {
    const upserted = await tx.aiCreditAccount.upsert({
      where: { userId },
      create: {
        userId,
        plan,
        monthlyCreditsLimit,
        monthlyCreditsUsed: 0,
        purchasedCreditsBalance: 0,
        periodStart,
        periodEnd,
        isAiBlocked: false,
      },
      update: {
        plan,
        monthlyCreditsLimit,
        monthlyCreditsUsed: 0,
        periodStart,
        periodEnd,
      },
    })

    await tx.aiUsageLedger.create({
      data: {
        userId,
        accountId: upserted.id,
        type: 'monthly_grant',
        creditsDelta: monthlyCreditsLimit,
        creditsBalanceAfter: monthlyCreditsLimit + upserted.purchasedCreditsBalance,
        metadata: {
          plan,
          period: periodStart.toISOString().slice(0, 7),
        } as unknown as Prisma.InputJsonValue,
      },
    })

    return upserted
  })

  auditLogFireAndForget({
    eventType: 'ai.credit.monthly_grant',
    category: 'billing',
    actorUserId: userId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: {
      plan,
      credits: monthlyCreditsLimit,
      periodStart: periodStart.toISOString(),
    },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Grant purchased credits (called after confirmed payment)
// ─────────────────────────────────────────────────────────────────────────────

export async function grantPurchasedCredits(
  userId: string,
  amount: number,
  metadata?: Record<string, unknown>,
): Promise<void> {
  if (amount <= 0) throw new Error('amount must be positive')

  const account = await prisma.aiCreditAccount.findUnique({ where: { userId } })
  if (!account) throw new Error(`No AI credit account for user ${userId}`)

  const newPurchasedBalance = account.purchasedCreditsBalance + amount

  await prisma.$transaction(async (tx) => {
    await tx.aiCreditAccount.update({
      where: { userId },
      data: { purchasedCreditsBalance: { increment: amount } },
    })

    await tx.aiUsageLedger.create({
      data: {
        userId,
        accountId: account.id,
        type: 'topup',
        creditsDelta: amount,
        creditsBalanceAfter:
          Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed) + newPurchasedBalance,
        metadata: (metadata ?? { source: 'manual' }) as unknown as Prisma.InputJsonValue,
      },
    })
  })

  auditLogFireAndForget({
    eventType: 'ai.credit.topup',
    category: 'billing',
    actorUserId: userId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { amount, ...(metadata ?? {}) },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Refund credits (called on provider error or cancellation)
// ─────────────────────────────────────────────────────────────────────────────

export async function refundAiCredits(
  userId: string,
  amount: number,
  reason: string,
): Promise<void> {
  if (amount <= 0) throw new Error('amount must be positive')

  const account = await prisma.aiCreditAccount.findUnique({ where: { userId } })
  if (!account) throw new Error(`No AI credit account for user ${userId}`)

  // Refunds go to purchasedCreditsBalance so they persist across period resets
  const newPurchasedBalance = account.purchasedCreditsBalance + amount

  await prisma.$transaction(async (tx) => {
    await tx.aiCreditAccount.update({
      where: { userId },
      data: { purchasedCreditsBalance: { increment: amount } },
    })

    await tx.aiUsageLedger.create({
      data: {
        userId,
        accountId: account.id,
        type: 'refund',
        creditsDelta: amount,
        creditsBalanceAfter:
          Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed) + newPurchasedBalance,
        metadata: { reason } as unknown as Prisma.InputJsonValue,
      },
    })
  })

  auditLogFireAndForget({
    eventType: 'ai.credit.refund',
    category: 'ai',
    actorUserId: userId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { amount, reason },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Placeholder: record provider usage on an existing ledger row
// Full implementation: AI-LIMITS-2 when provider metadata is tracked end-to-end
// ─────────────────────────────────────────────────────────────────────────────

export async function updateLedgerProviderUsage(
  ledgerId: string,
  usage: {
    model: string
    inputTokens: number
    outputTokens: number
    cachedInputTokens?: number
    providerCostUsd?: number
  },
): Promise<void> {
  await prisma.aiUsageLedger.update({
    where: { id: ledgerId },
    data: {
      model: usage.model,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      cachedInputTokens: usage.cachedInputTokens ?? null,
      providerCostUsd: usage.providerCostUsd != null
        ? new Prisma.Decimal(usage.providerCostUsd)
        : null,
    },
  })
}
