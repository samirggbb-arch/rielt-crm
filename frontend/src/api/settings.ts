import { api } from './axios'
import type { ApiKey, AppModules, NotificationPrefs, SettingsProfile, SettingsResponse, TeamMember } from '@/types/settings'

export const settingsApi = {
  get: async () => {
    const res = await api.get<SettingsResponse>('/settings')
    return res.data
  },
  updateProfile: async (data: Partial<SettingsProfile>) => {
    const res = await api.put<SettingsProfile>('/settings/profile', data)
    return res.data
  },
  updateNotifications: async (data: NotificationPrefs) => {
    const res = await api.put<NotificationPrefs>('/settings/notifications', data)
    return res.data
  },
  updateModules: async (data: AppModules) => {
    const res = await api.put<AppModules>('/settings/modules', data)
    return res.data
  },
  updateTeamMember: async (id: string, role: 'admin' | 'agent') => {
    const res = await api.patch<TeamMember>(`/settings/team/${id}`, { role })
    return res.data
  },
  deleteTeamMember: (id: string) => api.delete(`/settings/team/${id}`),
  createApiKey: async (name: string) => {
    const res = await api.post<ApiKey>('/settings/api-keys', { name })
    return res.data
  },
  revokeApiKey: (id: string) => api.delete(`/settings/api-keys/${id}`),
}
