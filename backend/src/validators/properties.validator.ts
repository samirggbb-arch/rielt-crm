type PropertyType = 'apartment' | 'house' | 'commercial' | 'land'
type PropertyStatus = 'draft' | 'active' | 'reserved' | 'sold' | 'archived'
type ListingCategory = 'residential' | 'rent' | 'commercial'

const VALID_TYPES: PropertyType[] = ['apartment', 'house', 'commercial', 'land']
const VALID_STATUSES: PropertyStatus[] = ['draft', 'active', 'reserved', 'sold', 'archived']
const VALID_LISTING_CATEGORIES: ListingCategory[] = ['residential', 'rent', 'commercial']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireText(value: unknown, field: string, max = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error(`${field}_INVALID`)
  if (value.trim().length > max) throw new Error(`${field}_INVALID`)
  return value.trim()
}

function requirePositiveNumber(value: unknown, field: string): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(n) || n < 0) throw new Error(`${field}_INVALID`)
  return n
}

function optionalPositiveNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null
  return requirePositiveNumber(value, field)
}

function optionalPositiveInt(value: unknown, field: string): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  if (Number.isNaN(n) || n < 0 || !Number.isInteger(n)) throw new Error(`${field}_INVALID`)
  return n
}

function optionalText(value: unknown, max = 2000): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.trim().length > max) throw new Error('DESCRIPTION_INVALID')
  return value.trim()
}

function requireType(value: unknown): PropertyType {
  if (typeof value !== 'string' || !VALID_TYPES.includes(value as PropertyType))
    throw new Error('TYPE_INVALID')
  return value as PropertyType
}

function requireStatus(value: unknown): PropertyStatus {
  if (typeof value !== 'string' || !VALID_STATUSES.includes(value as PropertyStatus))
    throw new Error('STATUS_INVALID')
  return value as PropertyStatus
}

function requireListingCategory(value: unknown): ListingCategory {
  if (value === undefined || value === null || value === '') return 'residential'
  if (typeof value !== 'string' || !VALID_LISTING_CATEGORIES.includes(value as ListingCategory))
    throw new Error('LISTING_CATEGORY_INVALID')
  return value as ListingCategory
}

function optionalStatus(value: unknown): PropertyStatus | undefined {
  if (value === undefined || value === null) return undefined
  return requireStatus(value)
}

export interface PhotoInput {
  storagePath: string
  publicUrl: string | null
}

export interface PropertyCreateInput {
  address: string
  listingCategory: ListingCategory
  propertyType: PropertyType
  price: number
  area: number | null
  bedrooms: number | null
  bathrooms: number | null
  description: string | null
  status: PropertyStatus
  photos: PhotoInput[]
}

export interface PropertyUpdateInput {
  address?: string
  listingCategory?: ListingCategory
  propertyType?: PropertyType
  price?: number
  area?: number | null
  bedrooms?: number | null
  bathrooms?: number | null
  description?: string | null
  status?: PropertyStatus
  photos?: PhotoInput[]
}

export interface PropertyListQuery {
  page: number
  limit: number
  listingCategory?: ListingCategory
  type?: PropertyType
  status?: PropertyStatus
  minPrice?: number
  maxPrice?: number
  search?: string
}

function parsePhotos(value: unknown): PhotoInput[] {
  if (!Array.isArray(value)) return []
  return value.filter(isRecord).map((p) => ({
    storagePath: typeof p['storagePath'] === 'string' ? p['storagePath'] : '',
    publicUrl: typeof p['publicUrl'] === 'string' ? p['publicUrl'] : null,
  })).filter((p) => p.storagePath)
}

export function validateCreatePropertyBody(body: unknown): PropertyCreateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  return {
    address: requireText(body['address'], 'ADDRESS', 300),
    listingCategory: requireListingCategory(body['listingCategory']),
    propertyType: requireType(body['propertyType']),
    price: requirePositiveNumber(body['price'], 'PRICE'),
    area: optionalPositiveNumber(body['area'], 'AREA'),
    bedrooms: optionalPositiveInt(body['bedrooms'], 'BEDROOMS'),
    bathrooms: optionalPositiveInt(body['bathrooms'], 'BATHROOMS'),
    description: optionalText(body['description']),
    status: requireStatus(body['status'] ?? 'draft'),
    photos: parsePhotos(body['photos']),
  }
}

export function validateUpdatePropertyBody(body: unknown): PropertyUpdateInput {
  if (!isRecord(body)) throw new Error('PAYLOAD_INVALID')
  const result: PropertyUpdateInput = {}
  if ('address' in body) result.address = requireText(body['address'], 'ADDRESS', 300)
  // PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — only apply listingCategory when a REAL value
  // is sent. A present-but-empty value ('' / null) must be treated as "no change" — never
  // silently coerced to the create-default 'residential', which would wipe a persisted
  // rent/commercial category on an unrelated edit. (Omitting the key already preserves it.)
  if ('listingCategory' in body && body['listingCategory'] != null && body['listingCategory'] !== '')
    result.listingCategory = requireListingCategory(body['listingCategory'])
  if ('propertyType' in body) result.propertyType = requireType(body['propertyType'])
  if ('price' in body) result.price = requirePositiveNumber(body['price'], 'PRICE')
  if ('area' in body) result.area = optionalPositiveNumber(body['area'], 'AREA')
  if ('bedrooms' in body) result.bedrooms = optionalPositiveInt(body['bedrooms'], 'BEDROOMS')
  if ('bathrooms' in body) result.bathrooms = optionalPositiveInt(body['bathrooms'], 'BATHROOMS')
  if ('description' in body) result.description = optionalText(body['description'])
  if ('status' in body) result.status = optionalStatus(body['status'])
  if ('photos' in body) result.photos = parsePhotos(body['photos'])
  if (Object.keys(result).length === 0) throw new Error('PAYLOAD_EMPTY')
  return result
}

export function validateListQuery(query: Record<string, unknown>): PropertyListQuery {
  const page = query['page'] ? Math.max(1, Number(query['page'])) : 1
  const limit = query['limit'] ? Math.min(100, Math.max(1, Number(query['limit']))) : 20
  const result: PropertyListQuery = { page: isNaN(page) ? 1 : page, limit: isNaN(limit) ? 20 : limit }

  if (query['type']) {
    if (!VALID_TYPES.includes(query['type'] as PropertyType)) throw new Error('TYPE_INVALID')
    result.type = query['type'] as PropertyType
  }
  if (query['listingCategory']) {
    if (!VALID_LISTING_CATEGORIES.includes(query['listingCategory'] as ListingCategory))
      throw new Error('LISTING_CATEGORY_INVALID')
    result.listingCategory = query['listingCategory'] as ListingCategory
  }
  if (query['status']) {
    if (!VALID_STATUSES.includes(query['status'] as PropertyStatus)) throw new Error('STATUS_INVALID')
    result.status = query['status'] as PropertyStatus
  }
  if (query['minPrice']) result.minPrice = Number(query['minPrice']) || 0
  if (query['maxPrice']) result.maxPrice = Number(query['maxPrice']) || undefined
  if (query['search'] && typeof query['search'] === 'string') result.search = query['search'].trim()

  return result
}
