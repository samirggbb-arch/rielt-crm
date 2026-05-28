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
}
