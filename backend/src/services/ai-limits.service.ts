import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'

type AiLimitType = 'parsing' | 'autoresponse' | 'voice_minutes'
type UsageColumn = 'parsing_count' | 'autoresponse_count' | 'voice_minutes'
type Plan = 'starter' | 'pro' | 'pro_ai'

const LIMITS: Record<Plan, Record<AiLimitType, number>> = {
  starter: { parsing: 0, autoresponse: 0, voice_minutes: 0 },
  pro: { parsing: 200, autoresponse: 0, voice_minutes: 60 },
  pro_ai: { parsing: 999, autoresponse: 150, voice_minutes: 180 },
}

const USAGE_COLUMNS: Record<AiLimitType, UsageColumn> = {
  parsing: 'parsing_count',
  autoresponse: 'autoresponse_count',
  voice_minutes: 'voice_minutes',
}

function supabase() {
  const sb = getSupabaseAdmin()
  if (!isSupabaseConfigured() || !sb) throw new Error('SUPABASE_NOT_CONFIGURED')
  return sb
}

function monthPeriod() {
  return `${new Date().toISOString().slice(0, 7)}-01`
}

function normalizePlan(value: unknown): Plan {
  return value === 'pro' || value === 'pro_ai' ? value : 'starter'
}

export async function checkAiLimit(userId: string, type: AiLimitType, amount = 1) {
  const sb = supabase()
  const usageColumn = USAGE_COLUMNS[type]
  const period = monthPeriod()
  const recentCutoff = new Date(Date.now() - 30_000).toISOString()
  const dayStart = new Date()
  dayStart.setHours(0, 0, 0, 0)

  const [recentResult, dailyResult] = await Promise.all([
    sb
      .from('ai_call_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', recentCutoff),
    sb
      .from('ai_call_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('created_at', dayStart.toISOString()),
  ])

  if ((recentResult.count ?? 0) > 0) return { allowed: false, remaining: 0, plan: 'starter' as Plan, current: 0, limit: 0, reason: 'rate_limited' }
  if ((dailyResult.count ?? 0) >= 50) return { allowed: false, remaining: 0, plan: 'starter' as Plan, current: 50, limit: 50, reason: 'daily_limit' }

  const { data: subscription } = await sb
    .from('subscriptions')
    .select('plan')
    .eq('user_id', userId)
    .maybeSingle()

  const plan = normalizePlan(subscription?.plan)
  const limit = LIMITS[plan][type]

  const { data: usage } = await sb
    .from('user_ai_usage')
    .select(usageColumn)
    .eq('user_id', userId)
    .eq('period', period)
    .maybeSingle()

  const usageRow = usage as Record<UsageColumn, number | string | null> | null
  const current = Number(usageRow?.[usageColumn] ?? 0)
  const remaining = Math.max(0, limit - current)

  if (remaining < amount) {
    return { allowed: false, remaining, plan, current, limit }
  }

  const { error } = await sb.rpc('increment_ai_usage', {
    p_user_id: userId,
    p_period: period,
    p_type: usageColumn,
    p_amount: amount,
  })
  if (error) throw error

  return { allowed: true, remaining: remaining - amount, plan, current: current + amount, limit }
}

export async function logAiCall(input: {
  userId: string
  feature: string
  model: string
  tokensUsed?: number
  durationMs?: number
  success?: boolean
  error?: string | null
}) {
  const sb = supabase()
  await sb.from('ai_call_logs').insert({
    user_id: input.userId,
    feature: input.feature,
    model: input.model,
    tokens_used: input.tokensUsed ?? 0,
    duration_ms: input.durationMs ?? 0,
    success: input.success ?? true,
    error: input.error ?? null,
  })
}

export function shouldWarnLimit(current: number, limit: number) {
  return limit > 0 && current / limit >= 0.8
}
