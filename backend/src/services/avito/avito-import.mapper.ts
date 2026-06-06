// Local copies of three tiny helpers from avito.service.ts (text /
// numberOrZero / toArray). Inlined here instead of shared because BL-203A
// is a pure-mapper extraction and only the second file (after
// avito-feed.service.ts) to need them. A dedicated
// services/avito/avito-shared.ts becomes worthwhile when the next
// extraction block (importItems body or stats) lands.

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function numberOrZero(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

function toArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : []
}

export function propertyTypeFromAvito(item: Record<string, unknown>) {
  const category =
    `${text(item['category']) || ''} ${text(item['category_name']) || ''} ${text(item['property_type']) || ''}`.toLowerCase()
  if (category.includes('дом') || category.includes('house')) return 'house'
  if (category.includes('зем') || category.includes('land')) return 'land'
  if (
    category.includes('офис') ||
    category.includes('коммер') ||
    category.includes('commercial')
  )
    return 'commercial'
  return 'apartment'
}

export function listingCategoryFromAvito(item: Record<string, unknown>) {
  const lease =
    `${text(item['operation_type']) || ''} ${text(item['lease_type']) || ''} ${text(item['category']) || ''}`.toLowerCase()
  if (lease.includes('аренд') || lease.includes('rent')) return 'rent'
  if (lease.includes('коммер')) return 'commercial'
  return 'residential'
}

export function collectImageUrls(item: Record<string, unknown>) {
  const candidates = [
    ...toArray(item['images']).flatMap((entry) => [
      text(entry['url']),
      text(entry['640x480']),
      text(entry['1280x960']),
    ]),
    ...toArray(item['photos']).flatMap((entry) => [
      text(entry['url']),
      text(entry['full_url']),
    ]),
  ]
  return Array.from(new Set(candidates.filter(Boolean) as string[]))
}

export function normalizeAvitoItem(item: Record<string, unknown>) {
  const externalItemId =
    text(item['id']) || text(item['item_id']) || text(item['ad_id'])
  const address =
    text(item['address']) ||
    text(item['title']) ||
    text((item['location'] as Record<string, unknown> | null)?.['address']) ||
    'Объект с Авито'
  const price = numberOrZero(item['price'])
  const area = item['area_total'] ?? item['area']
  const rooms = item['rooms'] ?? item['bedrooms']
  const description =
    text(item['description']) || text(item['title']) || 'Импортировано с Авито'
  const url = text(item['url']) || text(item['link'])

  return {
    externalItemId,
    address,
    price,
    area: area === null || area === undefined || area === '' ? null : Number(area),
    bedrooms: rooms === null || rooms === undefined || rooms === '' ? null : Number(rooms),
    bathrooms: null,
    description,
    propertyType: propertyTypeFromAvito(item),
    listingCategory: listingCategoryFromAvito(item),
    status: 'active',
    url,
    photos: collectImageUrls(item),
    raw: item,
  }
}
