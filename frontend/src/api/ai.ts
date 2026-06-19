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

// AI-CREDITS-BALANCE-VISIBILITY-1 — shared Russian wording so the balance cards explain that a
// successful AI action spends the MONTHLY bucket first (so "Купленные" can stay unchanged while the
// total drops). Keeps copy consistent across the header dropdown and the Telegram dashboard card.
export const COIN_SPEND_ORDER_COPY = 'Сначала расходуются месячные коины, затем купленные.'

// ── Dashboard cached weekly_report insight (DASHBOARD-AI-WEEKLY-REPORT-WIDGET-1) ──

export type AiInsightState = 'MISSING' | 'READY' | 'STALE' | 'GENERATING' | 'FAILED' | 'INVALIDATED'

/** weekly_report cost in Comisio Coins (mirrors backend ACTION_CREDIT_COSTS). */
export const WEEKLY_REPORT_COST = 5

export interface WeeklyReportContent {
  title?: string
  summary?: string
  highlights?: string[]
  risks?: string[]
  nextActions?: string[]
  metrics?: Record<string, unknown>
  range?: { start: string; end: string; days: number }
  // WEEKLY-REPORT-V2-PROMPT-QUALITY-1 — richer business fields (all optional;
  // absent on V1 cached reports). The renderer falls back to the V1 fields.
  opportunities?: string[]
  followUpNeeded?: string[]
  tomorrowActions?: string[]
  weekActions?: string[]
  weekScore?: number | null
  insufficientData?: boolean
  note?: string
}

/** Safe DTO from GET /ai/insights/dashboard/weekly-report — never carries internal fields. */
export interface DashboardWeeklyReportInsight {
  state: AiInsightState
  source: 'ai' | 'system' | 'placeholder'
  isAiGenerated: boolean
  isCached: boolean
  isStale: boolean
  isGenerating: boolean
  canGenerate: boolean
  canRefresh: boolean
  summaryText: string | null
  content: WeeklyReportContent | null
  generatedByJobId: string | null
  generatedAt: string | null
  staleAt: string | null
  errorCode: string | null
  errorMessage: string | null
  /** false when AI_RUNTIME_ENABLED is off — the widget disables Generate but still shows cache. */
  runtimeEnabled: boolean
}

export type AiJobStatusValue = 'QUEUED' | 'RUNNING' | 'RETRYING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED' | 'EXPIRED'

export interface AiJobStatusDto {
  id: string
  taskType: string
  status: AiJobStatusValue
  errorCode: string | null
  errorMessage: string | null
  createdAt: string
  /** Safe progress integers from the backend DTO (no provider data). May be absent on older responses. */
  attemptsCount?: number
  maxAttempts?: number
  deduped?: boolean
}

export const aiApi = {
  getBalance: async (): Promise<CoinsBalance> => {
    const res = await api.get<CoinsBalance>('/ai/balance')
    return res.data
  },

  /** READ-ONLY cached insight for the dashboard widget. Never enqueues / charges / calls a provider. */
  getDashboardWeeklyReport: async (): Promise<DashboardWeeklyReportInsight> => {
    const res = await api.get<DashboardWeeklyReportInsight>('/ai/insights/dashboard/weekly-report')
    return res.data
  },

  /** Explicit Generate/Refresh — enqueues a weekly_report job (gated + billed on success only). */
  createWeeklyReportJob: async (idempotencyKey: string): Promise<AiJobStatusDto> => {
    const res = await api.post<AiJobStatusDto>('/ai/jobs', { taskType: 'weekly_report', idempotencyKey })
    return res.data
  },

  /** Poll one job's status (read-only). */
  getAiJob: async (id: string): Promise<AiJobStatusDto> => {
    const res = await api.get<AiJobStatusDto>(`/ai/jobs/${id}`)
    return res.data
  },
}
