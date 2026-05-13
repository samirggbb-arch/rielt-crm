import { api } from './axios'
import { compactParams } from './query'
import type { Property, PropertyFormData, PropertyImportStub, PropertiesListParams, PropertiesListResponse } from '@/types/property'

export const propertiesApi = {
  getAll: (params: PropertiesListParams) =>
    api.get<PropertiesListResponse>('/properties', { params: compactParams(params) }),
  getById: (id: string) => api.get<Property>(`/properties/${id}`),
  create: (data: PropertyFormData) => api.post<Property>('/properties', data),
  update: (id: string, data: PropertyFormData) => api.put<Property>(`/properties/${id}`, data),
  delete: (id: string) => api.delete(`/properties/${id}`),
  deletePhoto: (propertyId: string, photoId: string) =>
    api.delete(`/properties/${propertyId}/photos/${photoId}`),
  importStub: () => api.post<PropertyImportStub>('/properties/import'),
}
