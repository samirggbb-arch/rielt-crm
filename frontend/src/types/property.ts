export type PropertyType = 'apartment' | 'house' | 'commercial' | 'land'
export type PropertyStatus = 'draft' | 'active' | 'reserved' | 'sold' | 'archived'
export type ListingCategory = 'residential' | 'rent' | 'commercial'

export interface PropertyPhoto {
  id: string
  storagePath: string
  publicUrl: string | null
}

export interface Property {
  id: string
  userId: string
  address: string
  listingCategory: ListingCategory
  propertyType: PropertyType
  price: number
  area: number | null
  bedrooms: number | null
  bathrooms: number | null
  description: string | null
  status: PropertyStatus
  createdAt: string
  updatedAt: string
  photos: PropertyPhoto[]
  thumbnail: string | null
}

export interface PropertyFormData {
  address: string
  listingCategory?: ListingCategory
  propertyType: PropertyType
  price: number
  area?: number | null
  bedrooms?: number | null
  bathrooms?: number | null
  description?: string | null
  status: PropertyStatus
  photos: { storagePath: string; publicUrl: string | null }[]
}

export interface PropertiesListResponse {
  data: Property[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface PropertiesListParams {
  page?: number
  limit?: number
  type?: PropertyType | ''
  listingCategory?: ListingCategory | ''
  status?: PropertyStatus | ''
  minPrice?: number | ''
  maxPrice?: number | ''
  search?: string
}

export interface PropertyImportStub {
  status: 'planned'
  message: string
  supportedFormats: string[]
  maxFileSizeMb: number
  fields: string[]
}
