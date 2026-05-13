import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import type { PropertyCreateInput, PropertyUpdateInput, PropertyListQuery, PhotoInput } from '../validators/properties.validator'

type PropertyType = 'apartment' | 'house' | 'commercial' | 'land'
type PropertyStatus = 'draft' | 'active' | 'reserved' | 'sold' | 'archived'
type ListingCategory = 'residential' | 'rent' | 'commercial'

interface PropertyRow {
  id: string
  user_id: string
  address: string
  listing_category?: ListingCategory
  property_type: PropertyType
  price: string | number
  area: string | number | null
  bedrooms: number | null
  bathrooms: number | null
  description: string | null
  status: PropertyStatus
  created_at: string
  updated_at: string
}

interface PhotoRow {
  id: string
  property_id: string
  user_id: string
  storage_path: string
  public_url: string | null
  created_at: string
}

function mapProperty(row: PropertyRow, photos: PhotoRow[] = []) {
  return {
    id: row.id,
    userId: row.user_id,
    address: row.address,
    listingCategory: row.listing_category ?? (row.property_type === 'commercial' ? 'commercial' : 'residential'),
    propertyType: row.property_type,
    price: Number(row.price),
    area: row.area !== null ? Number(row.area) : null,
    bedrooms: row.bedrooms ?? null,
    bathrooms: row.bathrooms ?? null,
    description: row.description ?? null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photos: photos.map((p) => ({
      id: p.id,
      storagePath: p.storage_path,
      publicUrl: p.public_url ?? null,
    })),
    thumbnail: photos[0]?.public_url ?? null,
  }
}

function supabase() {
  if (!isSupabaseConfigured()) throw new Error('SUPABASE_NOT_CONFIGURED')
  const admin = getSupabaseAdmin()
  if (!admin) throw new Error('SUPABASE_NOT_CONFIGURED')
  return admin
}

export async function listProperties(userId: string, query: PropertyListQuery) {
  const sb = supabase()
  const { page, limit, listingCategory, type, status, minPrice, maxPrice, search } = query

  let q = sb
    .from('properties')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (type) q = q.eq('property_type', type)
  if (listingCategory) q = q.eq('listing_category', listingCategory)
  if (status) q = q.eq('status', status)
  if (minPrice !== undefined) q = q.gte('price', minPrice)
  if (maxPrice !== undefined) q = q.lte('price', maxPrice)
  if (search) q = q.ilike('address', `%${search}%`)

  const from = (page - 1) * limit
  const { data, error, count } = await q.range(from, from + limit - 1)
  if (error) throw error

  const propertyIds = (data as PropertyRow[]).map((r) => r.id)
  let photosMap: Record<string, PhotoRow[]> = {}

  if (propertyIds.length > 0) {
    const { data: photos } = await sb
      .from('property_photos')
      .select('*')
      .in('property_id', propertyIds)
      .order('created_at', { ascending: true })

    if (photos) {
      for (const p of photos as PhotoRow[]) {
        if (!photosMap[p.property_id]) photosMap[p.property_id] = []
        photosMap[p.property_id]!.push(p)
      }
    }
  }

  return {
    data: (data as PropertyRow[]).map((r) => mapProperty(r, photosMap[r.id] ?? [])),
    pagination: {
      page,
      limit,
      total: count ?? 0,
      totalPages: Math.ceil((count ?? 0) / limit),
    },
  }
}

export async function getProperty(id: string, userId: string) {
  const sb = supabase()

  const [propResult, photosResult] = await Promise.all([
    sb.from('properties').select('*').eq('id', id).eq('user_id', userId).single(),
    sb.from('property_photos').select('*').eq('property_id', id).order('created_at', { ascending: true }),
  ])

  if (propResult.error || !propResult.data) throw new Error('NOT_FOUND')
  return mapProperty(propResult.data as PropertyRow, (photosResult.data ?? []) as PhotoRow[])
}

async function savePhotos(sb: ReturnType<typeof supabase>, propertyId: string, userId: string, photos: PhotoInput[]) {
  if (photos.length === 0) return
  await sb.from('property_photos').insert(
    photos.map((p) => ({
      property_id: propertyId,
      user_id: userId,
      storage_path: p.storagePath,
      public_url: p.publicUrl ?? null,
    }))
  )
}

export async function createProperty(userId: string, input: PropertyCreateInput) {
  const sb = supabase()

  const { data, error } = await sb
    .from('properties')
    .insert({
      user_id: userId,
      address: input.address,
      listing_category: input.listingCategory,
      property_type: input.propertyType,
      price: input.price,
      area: input.area ?? null,
      bedrooms: input.bedrooms ?? null,
      bathrooms: input.bathrooms ?? null,
      description: input.description ?? null,
      status: input.status,
    })
    .select('*')
    .single()

  if (error || !data) throw error || new Error('CREATE_FAILED')
  const row = data as PropertyRow

  if (input.photos.length > 0) await savePhotos(sb, row.id, userId, input.photos)

  return getProperty(row.id, userId)
}

export async function updateProperty(id: string, userId: string, input: PropertyUpdateInput) {
  const sb = supabase()
  await getProperty(id, userId)

  const updates: Record<string, unknown> = {}
  if ('address' in input) updates['address'] = input.address
  if ('listingCategory' in input) updates['listing_category'] = input.listingCategory
  if ('propertyType' in input) updates['property_type'] = input.propertyType
  if ('price' in input) updates['price'] = input.price
  if ('area' in input) updates['area'] = input.area ?? null
  if ('bedrooms' in input) updates['bedrooms'] = input.bedrooms ?? null
  if ('bathrooms' in input) updates['bathrooms'] = input.bathrooms ?? null
  if ('description' in input) updates['description'] = input.description ?? null
  if ('status' in input) updates['status'] = input.status

  if (Object.keys(updates).length > 0) {
    const { error } = await sb
      .from('properties')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
    if (error) throw error
  }

  if (input.photos !== undefined) {
    await sb.from('property_photos').delete().eq('property_id', id)
    if (input.photos.length > 0) await savePhotos(sb, id, userId, input.photos)
  }

  return getProperty(id, userId)
}

export async function deleteProperty(id: string, userId: string) {
  const sb = supabase()
  await getProperty(id, userId)
  const { error } = await sb.from('properties').delete().eq('id', id).eq('user_id', userId)
  if (error) throw error
}

export async function deletePhoto(propertyId: string, photoId: string, userId: string) {
  const sb = supabase()
  const { error } = await sb
    .from('property_photos')
    .delete()
    .eq('id', photoId)
    .eq('property_id', propertyId)
    .eq('user_id', userId)
  if (error) throw error
}

export async function getImportStub() {
  return {
    status: 'planned',
    message: 'Импорт объектов пока работает как заглушка. Поддержка Excel, CSV, XML и JSON будет добавлена следующим этапом.',
    supportedFormats: ['xlsx', 'xls', 'csv', 'xml', 'json'],
    maxFileSizeMb: 25,
    fields: ['address', 'propertyType', 'price', 'area', 'bedrooms', 'bathrooms', 'description', 'status'],
  }
}
