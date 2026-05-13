export type ClientStatus = 'Hot' | 'Warm' | 'Cold' | 'Closed'

export interface Client {
  id: string
  fullName: string
  phone: string
  email: string
  status: ClientStatus
  budget?: number
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface ClientFormData {
  fullName: string
  phone: string
  email: string
  status: ClientStatus
  budget?: number | null
  notes?: string | null
}

export interface ClientsListParams {
  page?: number
  limit?: number
  status?: ClientStatus | ''
  search?: string
  sortBy?: ClientSortBy
  sortOrder?: SortOrder
}

export type ClientSortBy = 'fullName' | 'createdAt' | 'status' | 'budget'
export type SortOrder = 'asc' | 'desc'

export interface ClientsListResponse {
  data: Client[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}
