import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { getAiBalance } from '../services/ai-credits.service'

function resetInDays(periodEnd: Date | null): number {
  if (!periodEnd) return 0
  const msLeft = new Date(periodEnd).getTime() - Date.now()
  return Math.max(0, Math.ceil(msLeft / 86_400_000))
}

export async function getBalance(req: AuthRequest, res: Response) {
  try {
    const balance = await getAiBalance(req.userId!)
    res.json({
      label: 'Comisio Coins',
      plan: balance.plan,
      monthlyLimit: balance.monthlyCreditsLimit,
      monthlyUsed: balance.monthlyCreditsUsed,
      monthlyRemaining: balance.monthlyCreditsRemaining,
      purchasedBalance: balance.purchasedCreditsBalance,
      totalAvailable: balance.totalCreditsAvailable,
      periodStart: balance.periodStart?.toISOString() ?? null,
      periodEnd: balance.periodEnd?.toISOString() ?? null,
      resetInDays: resetInDays(balance.periodEnd),
      isAiBlocked: balance.isAiBlocked,
    })
  } catch {
    res.status(500).json({ error: 'Не удалось загрузить баланс Comisio Coins' })
  }
}
