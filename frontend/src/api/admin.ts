import { api } from './axios'
import type { AdminAccess, AdminOverview } from '@/types/admin'

export const adminApi = {
  access: () => api.get<{ isAdmin: boolean }>('/admin/access'),
  overview: () => api.get<AdminOverview>('/admin/overview'),
  grantAccess: (data: { email: string; role: AdminAccess['role'] }) =>
    api.post<AdminAccess>('/admin/access', data),
  revokeAccess: (id: string) => api.delete<{ success: true }>(`/admin/access/${id}`),
}
