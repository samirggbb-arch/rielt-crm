import { Prisma } from '@prisma/client'
import prisma from '../utils/prisma'
import {
  grantMonthlyCredits,
  grantPurchasedCredits,
  ensureAiCreditAccount,
} from './ai-credits.service'
import { auditLogFireAndForget } from './audit-log.service'

// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers — exported for testing
// ─────────────────────────────────────────────────────────────────────────────

/** Returns the amount that can actually be revoked given the current balance. Never negative. */
export function computeRevokeAmount(requested: number, currentBalance: number): number {
  return Math.min(Math.max(0, requested), Math.max(0, currentBalance))
}

export interface RevokeAvailableBreakdown {
  actualRevoked: number
  fromPurchased: number
  fromMonthly: number
}

/**
 * Pure breakdown for revoking from total available (purchased first, then monthly remaining).
 * Neither bucket goes below zero. Exported for testing.
 */
export function computeRevokeAvailableBreakdown(
  requested: number,
  purchasedBalance: number,
  monthlyRemaining: number,
): RevokeAvailableBreakdown {
  const safePurchased = Math.max(0, purchasedBalance)
  const safeMonthly = Math.max(0, monthlyRemaining)
  const totalAvailable = safePurchased + safeMonthly
  const actualRevoked = Math.min(requested, totalAvailable)
  const fromPurchased = Math.min(safePurchased, actualRevoked)
  const fromMonthly = actualRevoked - fromPurchased
  return { actualRevoked, fromPurchased, fromMonthly }
}

function currentPeriodBounds(): { periodStart: Date; periodEnd: Date } {
  const now = new Date()
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999)
  return { periodStart, periodEnd }
}

async function requireUser(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  if (!user) throw new Error('USER_NOT_FOUND')
}

// ─────────────────────────────────────────────────────────────────────────────
// Plan management
// ─────────────────────────────────────────────────────────────────────────────

export async function adminGrantPlan(
  adminUserId: string,
  targetUserId: string,
  plan: 'free' | 'trial' | 'pro' | 'business',
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  const { periodStart, periodEnd } = currentPeriodBounds()
  await grantMonthlyCredits(targetUserId, plan, periodStart, periodEnd)
  auditLogFireAndForget({
    eventType: 'admin.plan.assign',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    metadata: { plan, reason },
  })
}

export async function adminRevokePlan(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  const { periodStart, periodEnd } = currentPeriodBounds()
  await grantMonthlyCredits(targetUserId, 'free', periodStart, periodEnd)
  auditLogFireAndForget({
    eventType: 'admin.plan.revoke',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    metadata: { reason },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// Coin management
// ─────────────────────────────────────────────────────────────────────────────

export async function adminGrantCoins(
  adminUserId: string,
  targetUserId: string,
  amount: number,
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  await ensureAiCreditAccount(targetUserId)
  await grantPurchasedCredits(targetUserId, amount, {
    reason,
    adminActorId: adminUserId,
    source: 'admin_grant',
  })
  auditLogFireAndForget({
    eventType: 'admin.coins.grant',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    metadata: { amount, reason },
  })
}

export async function adminRevokeCoins(
  adminUserId: string,
  targetUserId: string,
  amount: number,
  reason: string,
): Promise<{ requestedAmount: number; actualRevoked: number }> {
  await requireUser(targetUserId)

  const account = await prisma.aiCreditAccount.findUnique({ where: { userId: targetUserId } })
  if (!account) throw new Error('AI_ACCOUNT_NOT_FOUND')

  const actualRevoke = computeRevokeAmount(amount, account.purchasedCreditsBalance)

  if (actualRevoke > 0) {
    const monthlyRemaining = Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed)
    await prisma.$transaction(async (tx) => {
      await tx.aiCreditAccount.update({
        where: { userId: targetUserId },
        data: { purchasedCreditsBalance: { decrement: actualRevoke } },
      })
      await tx.aiUsageLedger.create({
        data: {
          userId: targetUserId,
          accountId: account.id,
          type: 'refund',
          creditsDelta: -actualRevoke,
          creditsBalanceAfter: monthlyRemaining + account.purchasedCreditsBalance - actualRevoke,
          metadata: {
            reason,
            adminActorId: adminUserId,
            requested: amount,
            actual: actualRevoke,
          } as unknown as Prisma.InputJsonValue,
        },
      })
    })
  }

  auditLogFireAndForget({
    eventType: 'admin.coins.revoke',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { requested: amount, actual: actualRevoke, reason },
  })

  return { requestedAmount: amount, actualRevoked: actualRevoke }
}

export async function adminRevokeAvailableCoins(
  adminUserId: string,
  targetUserId: string,
  amount: number,
  reason: string,
): Promise<{ requestedAmount: number; actualRevoked: number; fromPurchased: number; fromMonthly: number }> {
  await requireUser(targetUserId)

  const account = await prisma.aiCreditAccount.findUnique({ where: { userId: targetUserId } })
  if (!account) throw new Error('AI_ACCOUNT_NOT_FOUND')

  const monthlyRemaining = Math.max(0, account.monthlyCreditsLimit - account.monthlyCreditsUsed)
  const { actualRevoked, fromPurchased, fromMonthly } = computeRevokeAvailableBreakdown(
    amount,
    account.purchasedCreditsBalance,
    monthlyRemaining,
  )
  const totalAvailable = monthlyRemaining + account.purchasedCreditsBalance

  if (actualRevoked > 0) {
    await prisma.$transaction(async (tx) => {
      await tx.aiCreditAccount.update({
        where: { userId: targetUserId },
        data: {
          purchasedCreditsBalance: { decrement: fromPurchased },
          monthlyCreditsUsed: { increment: fromMonthly },
        },
      })
      await tx.aiUsageLedger.create({
        data: {
          userId: targetUserId,
          accountId: account.id,
          type: 'refund',
          creditsDelta: -actualRevoked,
          creditsBalanceAfter: totalAvailable - actualRevoked,
          metadata: {
            adminAction: 'revoke_available_coins',
            requestedAmount: amount,
            actualRevoked,
            fromPurchased,
            fromMonthly,
            reason,
            adminActorId: adminUserId,
          } as unknown as Prisma.InputJsonValue,
        },
      })
    })
  }

  auditLogFireAndForget({
    eventType: 'admin.comisio_coins.revoke_available',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { requestedAmount: amount, actualRevoked, fromPurchased, fromMonthly, reason },
  })

  return { requestedAmount: amount, actualRevoked, fromPurchased, fromMonthly }
}

// ─────────────────────────────────────────────────────────────────────────────
// Monthly limit override
// ─────────────────────────────────────────────────────────────────────────────

export async function adminSetMonthlyCoinsLimit(
  adminUserId: string,
  targetUserId: string,
  monthlyLimit: number,
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  const created = await ensureAiCreditAccount(targetUserId)

  const account = await prisma.aiCreditAccount.findUnique({ where: { userId: targetUserId } })
  if (!account) throw new Error('AI_ACCOUNT_NOT_FOUND')

  const oldLimit = account.monthlyCreditsLimit
  const delta = monthlyLimit - oldLimit
  const newMonthlyRemaining = Math.max(0, monthlyLimit - account.monthlyCreditsUsed)

  await prisma.$transaction(async (tx) => {
    await tx.aiCreditAccount.update({
      where: { userId: targetUserId },
      data: { monthlyCreditsLimit: monthlyLimit },
    })
    await tx.aiUsageLedger.create({
      data: {
        userId: targetUserId,
        accountId: account.id,
        type: 'monthly_grant',
        creditsDelta: delta,
        creditsBalanceAfter: newMonthlyRemaining + account.purchasedCreditsBalance,
        metadata: {
          adminAction: 'set_monthly_limit',
          oldLimit,
          newLimit: monthlyLimit,
          reason,
          adminActorId: adminUserId,
        } as unknown as Prisma.InputJsonValue,
      },
    })
  })

  auditLogFireAndForget({
    eventType: 'admin.coins.set_monthly_limit',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    entityId: created.id,
    metadata: { oldLimit, newLimit: monthlyLimit, reason },
  })
}

// ─────────────────────────────────────────────────────────────────────────────
// AI block / unblock
// ─────────────────────────────────────────────────────────────────────────────

export async function adminBlockAi(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  const account = await ensureAiCreditAccount(targetUserId)
  await prisma.aiCreditAccount.update({
    where: { userId: targetUserId },
    data: { isAiBlocked: true },
  })
  auditLogFireAndForget({
    eventType: 'admin.ai.block',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { reason },
  })
}

export async function adminUnblockAi(
  adminUserId: string,
  targetUserId: string,
  reason: string,
): Promise<void> {
  await requireUser(targetUserId)
  const account = await ensureAiCreditAccount(targetUserId)
  await prisma.aiCreditAccount.update({
    where: { userId: targetUserId },
    data: { isAiBlocked: false },
  })
  auditLogFireAndForget({
    eventType: 'admin.ai.unblock',
    category: 'billing',
    actorUserId: adminUserId,
    targetUserId,
    entityType: 'ai_credit_account',
    entityId: account.id,
    metadata: { reason },
  })
}
