import prisma from '../utils/prisma'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'

type DealStatus = 'inquiry' | 'viewing' | 'offer' | 'closed' | 'cancelled'

type AnalyticsDealRow = {
  id: string
  amount: string | number
  commission_percent: string | number | null
  status: DealStatus
  pipeline_stage: string | null
  created_at: string
  updated_at: string
  closed_at: string | null
}

type AnalyticsDeal = Omit<AnalyticsDealRow, 'amount' | 'created_at' | 'closed_at'> & {
  amount: number
  commissionPercent: number | null
  createdAt: Date
  updatedAt: Date
  closedAt: Date | null
}

export function emptyAnalytics() {
  const now = new Date()
  const revenueChart = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    return {
      date: d.toLocaleDateString('ru-RU', { month: 'short' }),
      revenue: 0,
    }
  })

  return {
    kpi: {
      totalDeals: 0,
      revenue: 0,
      closed: 0,
      avgDeal: 0,
      conversion: 0,
      avgDays: 0,
      commissionMonth: 0,
      viewingsWeek: 0,
      activeDeals: 0,
      dealsInThinking: 0,
      coldDeals: 0,
    },
    revenueChart,
    funnel: { inquiry: 0, viewing: 0, offer: 0, closed: 0 },
  }
}

function dealStage(deal: AnalyticsDeal) {
  return deal.pipeline_stage ?? deal.status
}

function isActiveDeal(deal: AnalyticsDeal) {
  return !['closed', 'cancelled', 'move_in', 'rejected'].includes(dealStage(deal))
}

function commissionAmount(deal: AnalyticsDeal) {
  return deal.commissionPercent !== null ? Math.round((deal.amount * deal.commissionPercent) / 100) : 0
}

function buildAnalytics(deals: AnalyticsDeal[], viewingsWeek: number) {
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const coldBefore = new Date(Date.now() - 5 * 86_400_000)
  const monthDeals = deals.filter((deal) => deal.createdAt >= startOfMonth)
  const closedDeals = monthDeals.filter((deal) => deal.status === 'closed')
  const closedAll = deals.filter((deal) => deal.status === 'closed')
  const revenue = closedDeals.reduce((sum, deal) => sum + commissionAmount(deal), 0)
  const avgDeal = closedDeals.length > 0 ? revenue / closedDeals.length : 0
  const conversion = monthDeals.length > 0 ? (closedDeals.length / monthDeals.length) * 100 : 0
  const closingDurations = closedAll
    .filter((deal) => deal.closedAt)
    .map((deal) => Math.max(0, (deal.closedAt!.getTime() - deal.createdAt.getTime()) / 86_400_000))
  const avgDays = closingDurations.length > 0
    ? closingDurations.reduce((sum, days) => sum + days, 0) / closingDurations.length
    : 0

  const revenueChart = Array.from({ length: 6 }).map((_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999)
    const monthClosedDeals = deals.filter((deal) => deal.status === 'closed' && deal.closedAt && deal.closedAt >= d && deal.closedAt <= end)
    const monthRevenue = monthClosedDeals.reduce((sum, deal) => sum + commissionAmount(deal), 0)
    return {
      date: d.toLocaleDateString('ru-RU', { month: 'short' }),
      revenue: monthRevenue,
      deals: monthClosedDeals.length,
    }
  })

  return {
    kpi: {
      totalDeals: monthDeals.length,
      revenue,
      closed: closedDeals.length,
      avgDeal,
      conversion,
      avgDays,
      commissionMonth: revenue,
      viewingsWeek,
      activeDeals: deals.filter(isActiveDeal).length,
      dealsInThinking: deals.filter((deal) => dealStage(deal) === 'thinking').length,
      coldDeals: deals.filter((deal) => isActiveDeal(deal) && deal.updatedAt < coldBefore).length,
    },
    revenueChart,
    funnel: {
      inquiry: deals.filter((deal) => deal.status === 'inquiry').length,
      viewing: deals.filter((deal) => deal.status === 'viewing').length,
      offer: deals.filter((deal) => deal.status === 'offer').length,
      closed: deals.filter((deal) => deal.status === 'closed').length,
    },
  }
}

function schemaMessage(error: unknown) {
  if (!error || typeof error !== 'object' || !('message' in error)) return ''
  return String((error as { message?: unknown }).message ?? '')
}

function isMissingSchemaFeature(error: unknown) {
  const message = schemaMessage(error).toLowerCase()
  return (
    message.includes('schema cache') ||
    message.includes('could not find the') ||
    message.includes('does not exist')
  )
}

export async function getAnalytics(userId: string) {
  const supabaseAdmin = getSupabaseAdmin()

  if (isSupabaseConfigured() && supabaseAdmin) {
    const now = new Date()
    const startOfWeek = new Date(now)
    const day = startOfWeek.getDay() || 7
    startOfWeek.setDate(startOfWeek.getDate() - day + 1)
    startOfWeek.setHours(0, 0, 0, 0)

    let dealsResult: { data: unknown; error: unknown } = await supabaseAdmin
      .from('deals')
      .select('id, amount, commission_percent, status, pipeline_stage, created_at, updated_at, closed_at')
      .eq('user_id', userId)

    if (dealsResult.error && isMissingSchemaFeature(dealsResult.error)) {
      dealsResult = await supabaseAdmin
        .from('deals')
        .select('id, amount, commission_percent, status, created_at, updated_at, closed_at')
        .eq('user_id', userId)
    }

    const viewingsResult = await supabaseAdmin
      .from('deal_showings')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .gte('scheduled_at', startOfWeek.toISOString())

    if (dealsResult.error) throw dealsResult.error

    const viewingsWeek = viewingsResult.error && !isMissingSchemaFeature(viewingsResult.error)
      ? 0
      : (viewingsResult.count ?? 0)

    const deals = ((dealsResult.data ?? []) as AnalyticsDealRow[]).map((deal) => ({
      id: deal.id,
      amount: Number(deal.amount),
      commission_percent: deal.commission_percent,
      commissionPercent: deal.commission_percent !== null ? Number(deal.commission_percent) : null,
      status: deal.status,
      pipeline_stage: deal.pipeline_stage ?? null,
      createdAt: new Date(deal.created_at),
      created_at: deal.created_at,
      updatedAt: new Date(deal.updated_at),
      updated_at: deal.updated_at,
      closedAt: deal.closed_at ? new Date(deal.closed_at) : null,
      closed_at: deal.closed_at,
    }))

    return buildAnalytics(deals, viewingsWeek)
  }

  const deals = await prisma.deal.findMany({
    where: { userId },
    select: { id: true, budget: true, commission: true, status: true, stage: true, createdAt: true, updatedAt: true },
  })

  const mappedDeals: AnalyticsDeal[] = deals.map((d) => ({
    id: d.id,
    amount: d.budget ?? 0,
    commission_percent: d.commission,
    commissionPercent: d.commission ?? null,
    status: d.status as DealStatus,
    pipeline_stage: d.stage,
    created_at: d.createdAt.toISOString(),
    updated_at: d.updatedAt.toISOString(),
    closed_at: d.status === 'closed' ? d.updatedAt.toISOString() : null,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
    closedAt: d.status === 'closed' ? d.updatedAt : null,
  }))

  return buildAnalytics(mappedDeals, 0)
}
