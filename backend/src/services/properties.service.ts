import prisma from '../utils/prisma'
import type { PropertyCreateInput, PropertyUpdateInput, PropertyListQuery } from '../validators/properties.validator'

function mapPhoto(p: { id: string; url: string }) {
  return { id: p.id, storagePath: p.url, publicUrl: p.url }
}

function mapProperty(row: {
  id: string; userId: string; title: string; type: string; address: string
  price: number | null; area: number | null; rooms: number | null
  bathrooms: number | null
  floor: number | null; totalFloors: number | null; description: string | null
  status: string; listingCategory: string; createdAt: Date; updatedAt: Date
  photos: { id: string; url: string }[]
}) {
  const photos = row.photos.map(mapPhoto)
  return {
    id: row.id,
    userId: row.userId,
    address: row.address,
    // PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — read the persisted column (was derived from `type`).
    listingCategory: row.listingCategory,
    propertyType: row.type,
    price: row.price ?? 0,
    area: row.area,
    bedrooms: row.rooms,
    // PROPERTY-CREATE-EDIT-FLOW-AUDIT-1 — read the persisted bathrooms column (was always null).
    bathrooms: row.bathrooms,
    description: row.description ?? null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    photos,
    thumbnail: photos[0]?.publicUrl ?? null,
  }
}

async function fetchProperty(id: string, userId: string) {
  const p = await prisma.property.findFirst({
    where: { id, userId },
    include: { photos: { orderBy: { createdAt: 'asc' } } },
  })
  if (!p) throw new Error('NOT_FOUND')
  return p
}

export async function listProperties(userId: string, query: PropertyListQuery) {
  const { page, limit, listingCategory, type, status, minPrice, maxPrice, search } = query
  const where: Record<string, unknown> = { userId }
  if (type) where['type'] = type
  // PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — filter by the persisted `listing_category`
  // column directly (replaces the old `type`-derived heuristic + `rent_not_persisted` hack).
  if (listingCategory) where['listingCategory'] = listingCategory
  if (status) where['status'] = status
  if (search) where['address'] = { contains: search, mode: 'insensitive' }
  if (minPrice !== undefined || maxPrice !== undefined) {
    where['price'] = {
      ...(minPrice !== undefined ? { gte: minPrice } : {}),
      ...(maxPrice !== undefined ? { lte: maxPrice } : {}),
    }
  }

  const [total, rows] = await Promise.all([
    prisma.property.count({ where }),
    prisma.property.findMany({
      where,
      include: { photos: { orderBy: { createdAt: 'asc' } } },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ])

  return {
    data: rows.map(mapProperty),
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  }
}

export async function getProperty(id: string, userId: string) {
  return mapProperty(await fetchProperty(id, userId))
}

export async function createProperty(userId: string, input: PropertyCreateInput) {
  const property = await prisma.property.create({
    data: {
      userId,
      title: input.address,
      type: input.propertyType,
      address: input.address,
      price: input.price,
      area: input.area,
      rooms: input.bedrooms,
      bathrooms: input.bathrooms,
      description: input.description,
      status: input.status,
      listingCategory: input.listingCategory,
    },
    include: { photos: true },
  })

  if (input.photos.length > 0) {
    await prisma.propertyPhoto.createMany({
      data: input.photos.map((ph) => ({
        propertyId: property.id,
        url: ph.publicUrl ?? ph.storagePath,
      })),
    })
  }

  return getProperty(property.id, userId)
}

export async function updateProperty(id: string, userId: string, input: PropertyUpdateInput) {
  await fetchProperty(id, userId)
  const data: Record<string, unknown> = {}
  if ('address' in input) { data['address'] = input.address; data['title'] = input.address }
  if ('listingCategory' in input) data['listingCategory'] = input.listingCategory
  if ('propertyType' in input) data['type'] = input.propertyType
  if ('price' in input) data['price'] = input.price
  if ('area' in input) data['area'] = input.area
  if ('bedrooms' in input) data['rooms'] = input.bedrooms
  if ('bathrooms' in input) data['bathrooms'] = input.bathrooms
  if ('description' in input) data['description'] = input.description
  if ('status' in input) data['status'] = input.status
  if (Object.keys(data).length > 0) {
    await prisma.property.update({ where: { id }, data })
  }

  if (input.photos !== undefined) {
    await prisma.$transaction(async (tx) => {
      await tx.propertyPhoto.deleteMany({ where: { propertyId: id } })
      if (input.photos!.length > 0) {
        await tx.propertyPhoto.createMany({
          data: input.photos!.map((ph) => ({
            propertyId: id,
            url: ph.publicUrl ?? ph.storagePath,
          })),
        })
      }
    })
  }

  return getProperty(id, userId)
}

export async function deleteProperty(id: string, userId: string) {
  await fetchProperty(id, userId)
  await prisma.property.delete({ where: { id } })
}

export async function deletePhoto(propertyId: string, photoId: string, userId: string) {
  await fetchProperty(propertyId, userId)
  await prisma.propertyPhoto.deleteMany({ where: { id: photoId, propertyId } })
}

export async function getImportStub() {
  return {
    status: 'planned',
    message: 'Импорт объектов пока работает как заглушка.',
    supportedFormats: ['xlsx', 'xls', 'csv', 'xml', 'json'],
    maxFileSizeMb: 25,
    fields: ['address', 'propertyType', 'price', 'area', 'bedrooms', 'bathrooms', 'description', 'status'],
  }
}
