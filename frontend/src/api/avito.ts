import { api } from './axios'
import type {
  AvitoAccountStatus,
  AvitoImportResult,
  AvitoPublication,
  AvitoPublishResult,
  AvitoStatsSummary,
} from '@/types/avito'

export const avitoApi = {
  getAccount: () => api.get<AvitoAccountStatus>('/avito/account'),
  disconnect: () => api.delete<{ connected: boolean }>('/avito/account'),
  getOAuthUrl: () => api.get<{ url: string }>('/avito/oauth/connect'),
  importItems: () => api.post<AvitoImportResult>('/avito/import-items'),
  getPublication: (propertyId: string) =>
    api.get<AvitoPublication | null>(`/avito/properties/${propertyId}/publication`),
  publishProperty: (propertyId: string) =>
    api.post<AvitoPublishResult>(`/avito/properties/${propertyId}/publish`),
  syncPrice: (propertyId: string) =>
    api.post<{ success: boolean }>(`/avito/properties/${propertyId}/sync-price`),
  getStats: (propertyId: string, days: 7 | 30) =>
    api.get<AvitoStatsSummary>(`/avito/properties/${propertyId}/stats`, { params: { days } }),
}
