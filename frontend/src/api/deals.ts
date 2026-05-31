import { api } from './axios'
import type { Deal, DealFormData, DealShowing, DealShowingFormData, DealShowingUpdateStatus, DealTask, DealTaskFormData, PropertySelectOption, RentActionFormData } from '@/types/deal'
import type { Client } from '@/types/client'

export const dealsApi = {
  getAll: () => api.get<Deal[]>('/deals'),
  getById: (id: string) => api.get<Deal>(`/deals/${id}`),
  create: (data: DealFormData) => api.post<Deal>('/deals', data),
  update: (id: string, data: Partial<DealFormData>) => api.put<Deal>(`/deals/${id}`, data),
  patchStatus: (id: string, status: string) => api.patch<Deal>(`/deals/${id}/status`, { status }),
  patchStage: (id: string, pipelineStage: string) => api.patch<Deal>(`/deals/${id}/stage`, { pipelineStage }),
  rentAction: (id: string, data: RentActionFormData) => api.post<Deal>(`/deals/${id}/rent-action`, data),
  delete: (id: string) => api.delete(`/deals/${id}`),
  exportCsv: () => api.get<Blob>('/deals/export.csv', { responseType: 'blob' }),
  createTask: (dealId: string, data: DealTaskFormData) => api.post<DealTask>(`/deals/${dealId}/tasks`, data),
  completeTask: (dealId: string, taskId: string) => api.patch<DealTask>(`/deals/${dealId}/tasks/${taskId}/complete`),
  createShowing: (dealId: string, data: DealShowingFormData) => api.post<DealShowing>(`/deals/${dealId}/showings`, data),
  updateShowing: (dealId: string, showingId: string, result: DealShowingUpdateStatus) =>
    api.patch<DealShowing>(`/deals/${dealId}/showings/${showingId}`, { result }),
  propertiesForSelect: () => api.get<PropertySelectOption[]>('/deals/properties-select'),
  clientsForSelect: () =>
    api.get<{ data: Client[] }>('/clients', {
      params: { limit: 100, sortBy: 'fullName', sortOrder: 'asc' },
    }),
}
