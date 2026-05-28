const PRICE_TABLE: Record<string, { inputPer1M: number; outputPer1M: number }> = {
  'claude-sonnet-4-6':         { inputPer1M: 3.00,  outputPer1M: 15.00 },
  'claude-haiku-4-5-20251001': { inputPer1M: 0.80,  outputPer1M: 4.00  },
  'claude-opus-4-7':           { inputPer1M: 15.00, outputPer1M: 75.00 },
}

const FALLBACK_PRICE = PRICE_TABLE['claude-sonnet-4-6']

export interface ProviderCostResult {
  costUsd: number
  costRub: number
  isEstimated: boolean
}

export function computeProviderCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): ProviderCostResult {
  const rubRate = Number(process.env.AI_USD_RUB_RATE ?? '90')
  const prices = PRICE_TABLE[model]
  const isEstimated = prices == null

  const { inputPer1M, outputPer1M } = prices ?? FALLBACK_PRICE
  const costUsd = (inputTokens * inputPer1M + outputTokens * outputPer1M) / 1_000_000
  const costRub = costUsd * rubRate

  return { costUsd, costRub, isEstimated }
}
