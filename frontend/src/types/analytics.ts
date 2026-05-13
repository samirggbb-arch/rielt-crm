export interface KpiData {
  totalDeals: number
  revenue: number
  closed: number
  avgDeal: number
  conversion: number
  avgDays: number
  commissionMonth: number
  viewingsWeek: number
  activeDeals: number
  dealsInThinking: number
  coldDeals: number
}

export interface RevenueChartPoint {
  date: string
  revenue: number
  deals: number
}

export interface FunnelData {
  inquiry: number
  viewing: number
  offer: number
  closed: number
}

export interface AnalyticsData {
  kpi: KpiData
  revenueChart: RevenueChartPoint[]
  funnel: FunnelData
}
