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

// VOICE-AI-USAGE-LEDGER-1 — transcription pricing (duration-based). Whisper-1 is billed by
// OpenAI at $0.006/min (rounded to the second). Rate is configurable via env so finance can
// adjust without a code change; cost is flagged estimated for non-whisper-1 models. Reuses the
// same AI_USD_RUB_RATE as text AI so admin finance totals stay in one currency convention.
const VOICE_PRICE_PER_MINUTE_USD: Record<string, number> = {
  'whisper-1': 0.006,
}
const VOICE_FALLBACK_USD_PER_MINUTE = 0.006

export function computeVoiceTranscriptionCost(
  durationSec: number,
  model = 'whisper-1',
  // ADMIN-AI-PROVIDER-CONTROL-1 — admin-config rates override env/table when provided.
  opts: { usdPerMinute?: number | null; usdRubRate?: number | null } = {},
): ProviderCostResult {
  const rubRate = opts.usdRubRate != null ? opts.usdRubRate : Number(process.env.AI_USD_RUB_RATE ?? '90')
  const envPerMinute = process.env.AI_WHISPER_USD_PER_MINUTE
  const tablePerMinute = VOICE_PRICE_PER_MINUTE_USD[model]
  const isEstimated = opts.usdPerMinute == null && tablePerMinute == null && envPerMinute == null
  const perMinute = opts.usdPerMinute != null
    ? opts.usdPerMinute
    : (envPerMinute != null ? Number(envPerMinute) : (tablePerMinute ?? VOICE_FALLBACK_USD_PER_MINUTE))

  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0
  const costUsd = (safeDuration / 60) * perMinute
  const costRub = costUsd * rubRate

  return { costUsd, costRub, isEstimated }
}
