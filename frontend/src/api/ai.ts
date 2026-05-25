import { api } from './axios'

export interface CoinsBalance {
  label: string
  plan: string
  monthlyLimit: number
  monthlyUsed: number
  monthlyRemaining: number
  purchasedBalance: number
  totalAvailable: number
  periodStart: string | null
  periodEnd: string | null
  resetInDays: number
  isAiBlocked: boolean
}

export const aiApi = {
  getBalance: async (): Promise<CoinsBalance> => {
    const res = await api.get<CoinsBalance>('/ai/balance')
    return res.data
  },
}
