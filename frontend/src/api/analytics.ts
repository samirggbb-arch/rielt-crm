import { api } from './axios'
import type { AnalyticsData } from '@/types/analytics'

export const analyticsApi = {
  getAll: () => api.get<AnalyticsData>('/analytics'),
}
