import { api } from './axios'
import { compactParams } from './query'
import type { Client, ClientFormData, ClientsListParams, ClientsListResponse } from '@/types/client'

export const clientsApi = {
  getAll: (params: ClientsListParams) =>
    api.get<ClientsListResponse>('/clients', { params: compactParams(params) }),
  getById: (id: string) => api.get<Client>(`/clients/${id}`),
  create: (data: ClientFormData) => api.post<Client>('/clients', data),
  update: (id: string, data: ClientFormData) => api.put<Client>(`/clients/${id}`, data),
  delete: (id: string) => api.delete(`/clients/${id}`),
  options: (search?: string) =>
    api.get<ClientsListResponse>('/clients', {
      params: compactParams({ limit: 100, search, sortBy: 'fullName', sortOrder: 'asc' }),
    }),
}
