import { api } from './axios'
import type {
  AdminAccess,
  AdminOverview,
  AdminPlan,
  AdminPaginatedResponse,
  AdminUserWithBilling,
  AdminUserBillingResponse,
  AdminLedgerRow,
  AdminAuditRow,
  AiFinanceSummary,
  AiFinanceUsageRow,
  AiFinanceFilters,
  AdminTelegramLogRow,
  AdminAiProvidersResponse,
  AdminAiProviderConfig,
  AdminAiProviderPatch,
} from '@/types/admin'

export const adminApi = {
  // ── Existing ───────────────────────────────────────────────────────────────
  access: () => api.get<{ isAdmin: boolean }>('/admin/access'),
  overview: () => api.get<AdminOverview>('/admin/overview'),
  grantAccess: (data: { email: string; role: AdminAccess['role'] }) =>
    api.post<AdminAccess>('/admin/access', data),
  revokeAccess: (id: string) => api.delete<{ success: true }>(`/admin/access/${id}`),

  // ── User listing ───────────────────────────────────────────────────────────
  listUsers: (page = 1, limit = 20) =>
    api.get<AdminPaginatedResponse<AdminUserWithBilling>>(`/admin/users?page=${page}&limit=${limit}`),

  // ── User billing ──────────────────────────────────────────────────────────
  getUserBilling: (userId: string) =>
    api.get<AdminUserBillingResponse>(`/admin/users/${userId}/billing`),

  getUserLedger: (userId: string, page = 1, limit = 20) =>
    api.get<AdminPaginatedResponse<AdminLedgerRow>>(`/admin/users/${userId}/ledger?page=${page}&limit=${limit}`),

  getUserAuditLog: (userId: string, page = 1, limit = 20) =>
    api.get<AdminPaginatedResponse<AdminAuditRow>>(`/admin/users/${userId}/audit-log?page=${page}&limit=${limit}`),

  // ── Telegram inbox logs (TELEGRAM-INBOX-EVENT-LOG-1) ────────────────────────
  getUserTelegramLogs: (
    userId: string,
    opts: { page?: number; limit?: number; handler?: string; routeResult?: string } = {},
  ) => {
    const q = new URLSearchParams({ page: String(opts.page ?? 1), limit: String(opts.limit ?? 20) })
    if (opts.handler) q.set('handler', opts.handler)
    if (opts.routeResult) q.set('routeResult', opts.routeResult)
    return api.get<AdminPaginatedResponse<AdminTelegramLogRow>>(`/admin/users/${userId}/telegram-logs?${q.toString()}`)
  },

  // ── Plan management ────────────────────────────────────────────────────────
  grantPlan: (userId: string, plan: AdminPlan, reason: string) =>
    api.post<{ ok: true }>(`/admin/users/${userId}/grant-plan`, { plan, reason }),

  revokePlan: (userId: string, reason: string) =>
    api.delete<{ ok: true }>(`/admin/users/${userId}/plan`, { data: { reason } }),

  // ── Coin management ────────────────────────────────────────────────────────
  grantCoins: (userId: string, amount: number, reason: string) =>
    api.post<{ ok: true }>(`/admin/users/${userId}/grant-coins`, { amount, reason }),

  revokeCoins: (userId: string, amount: number, reason: string) =>
    api.post<{ ok: true; requestedAmount: number; actualRevoked: number }>(
      `/admin/users/${userId}/revoke-coins`,
      { amount, reason },
    ),

  // ── Monthly limit override ─────────────────────────────────────────────────
  setMonthlyCoinsLimit: (userId: string, monthlyLimit: number, reason: string) =>
    api.post<{ ok: true }>(`/admin/users/${userId}/set-monthly-coins-limit`, { monthlyLimit, reason }),

  // ── Revoke from total available (purchased first, then monthly) ────────────
  revokeAvailableCoins: (userId: string, amount: number, reason: string) =>
    api.post<{ ok: true; requestedAmount: number; actualRevoked: number; fromPurchased: number; fromMonthly: number }>(
      `/admin/users/${userId}/revoke-available-coins`,
      { amount, reason },
    ),

  // ── AI block ───────────────────────────────────────────────────────────────
  blockAi: (userId: string, reason: string) =>
    api.post<{ ok: true }>(`/admin/users/${userId}/block-ai`, { reason }),

  unblockAi: (userId: string, reason: string) =>
    api.post<{ ok: true }>(`/admin/users/${userId}/unblock-ai`, { reason }),

  // ── AI Finance dashboard ───────────────────────────────────────────────────
  getAiFinanceSummary: (filters?: AiFinanceFilters) =>
    api.get<AiFinanceSummary>('/admin/ai-finance/summary', { params: filters }),

  getAiFinanceUsage: (filters?: AiFinanceFilters & { page?: number; pageSize?: number }) =>
    api.get<{ items: AiFinanceUsageRow[]; total: number; page: number; pageSize: number; totalPages: number }>(
      '/admin/ai-finance/usage',
      { params: filters },
    ),

  exportAiFinanceCsv: async (filters?: AiFinanceFilters) => {
    const res = await api.get('/admin/ai-finance/export.csv', {
      params: filters,
      responseType: 'blob',
    })
    const url = URL.createObjectURL(new Blob([res.data as BlobPart], { type: 'text/csv' }))
    const date = new Date().toISOString().slice(0, 10)
    const a = document.createElement('a')
    a.href = url
    a.download = `ai-finance-${date}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },

  // ── AI Runtime observability/control (ADMIN-VISIBILITY-1) ────────────────────
  aiJobs: (filters: AdminAiJobsFilters) =>
    api.get<AdminAiJobsResponse>('/admin/ai/jobs', { params: filters }),
  aiJobDetail: (id: string) => api.get<AdminAiJobDetail>(`/admin/ai/jobs/${id}`),
  aiQueueHealth: () => api.get<AdminAiQueueHealth>('/admin/ai/queue-health'),
  retryAiJob: (id: string) => api.post<AdminAiJobDetail>(`/admin/ai/jobs/${id}/retry`),
  cancelAiJob: (id: string) => api.post<AdminAiJobDetail>(`/admin/ai/jobs/${id}/cancel`),
  // Soft runtime controls (ADMIN-AI-RUNTIME-CONTROLS-1) — read is safe; PATCH only
  // on an explicit, confirmed admin action (never on render).
  aiRuntimeControls: () => api.get<AdminAiRuntimeControls>('/admin/ai/runtime-controls'),
  updateAiRuntimeControls: (patch: AdminAiRuntimeControlsPatch) =>
    api.patch<AdminAiRuntimeControls>('/admin/ai/runtime-controls', patch),

  // ── AI Providers (ADMIN-AI-PROVIDER-CONTROL-1) — selection only; never keys ──
  listAiProviders: () => api.get<AdminAiProvidersResponse>('/admin/ai/providers'),
  updateAiProvider: (useCase: string, patch: AdminAiProviderPatch) =>
    api.patch<AdminAiProviderConfig>(`/admin/ai/providers/${useCase}`, patch),
  testAiProvider: (provider: string) =>
    api.post<{ provider: string; keyStatus: string; textCapable: boolean; message: string }>('/admin/ai/providers/test', { provider }),
  testAiVoiceCapability: (provider: string) =>
    api.post<{ provider: string; supportsVoice: boolean; keyStatus: string; message: string }>('/admin/ai/providers/test-voice-capability', { provider }),
}

// ── Admin AI Runtime types (DTOs from the admin AI endpoints) ──────────────────

export interface AdminAiJobsFilters {
  status?: string
  taskType?: string
  userId?: string
  from?: string
  to?: string
  hasCharge?: boolean
  hasInsight?: boolean
  failedOnly?: boolean
  stuckOnly?: boolean
  page?: number
  pageSize?: number
}

export interface AdminAiJobRow {
  id: string
  taskType: string
  status: string
  userId: string
  createdAt: string
  updatedAt: string
  availableAt: string
  startedAt: string | null
  finishedAt: string | null
  attemptsCount: number
  maxAttempts: number
  lastErrorCode: string | null
  lastErrorMessage: string | null
  hasCharge: boolean
  chargedLedgerIdShort: string | null
  hasInsight: boolean
  durationMs: number | null
  cancelRequested: boolean
  isStuck: boolean
  canRetry: boolean
  canCancel: boolean
}

export interface AdminAiJobsResponse {
  jobs: AdminAiJobRow[]
  page: number
  pageSize: number
  total: number
}

export interface AdminAiJobAttempt {
  attemptNo: number
  status: string
  provider: string | null
  startedAt: string | null
  finishedAt: string | null
  totalTokens: number | null
  errorCode: string | null
  errorMessage: string | null
}

export interface AdminAiJobDetail extends AdminAiJobRow {
  attempts: AdminAiJobAttempt[]
  billing: { ledgerIdShort: string | null; creditsCharged: number; chargedAt: string } | null
  insight: { insightIdShort: string | null; status: string; generatedAt: string | null } | null
}

export interface AdminAiProviderBudget {
  guardEnabled: boolean
  available: boolean
  reason: string
  failClosed: boolean
  dailyLimitCents: number | null
  monthlyLimitCents: number | null
  dailySpentCents: number | null
  monthlySpentCents: number | null
}

export interface AdminAiQueueHealth {
  countsByStatus: Record<string, number>
  countsByTaskType: Record<string, number>
  stuckCount: number
  failedLast24h: number
  chargedCount: number
  latestErrors: Array<{ errorCode: string; count: number }>
  runtimeEnabled: boolean
  workerEnabled: boolean
  providerBudget: AdminAiProviderBudget
  generatedAt: string
}

// ── Soft AI Runtime controls (ADMIN-AI-RUNTIME-CONTROLS-1) ─────────────────────
// Hard env gates (Coolify) are the upper switch; soft switches can only narrow.
export interface AdminAiRuntimeControls {
  // Hard env gates (read-only; backward-compatible aliases kept too).
  runtimeEnabled: boolean
  workerEnabled: boolean
  hardRuntimeEnabled: boolean
  hardWorkerEnabled: boolean
  // Soft admin switches.
  softRuntimeEnabled: boolean
  softWorkerEnabled: boolean
  emergencyStop: boolean
  // Effective decision = hard env AND soft AND not emergency-stopped.
  effectiveRuntimeEnabled: boolean
  effectiveWorkerEnabled: boolean
  providerBudget: AdminAiProviderBudget
  generatedAt: string
  control: {
    reason: string | null
    updatedByUserId: string | null
    updatedAt: string | null
  }
}

export interface AdminAiRuntimeControlsPatch {
  softRuntimeEnabled?: boolean
  softWorkerEnabled?: boolean
  emergencyStop?: boolean
  reason?: string | null
}
