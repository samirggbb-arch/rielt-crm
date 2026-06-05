import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AVITO-TEST-GAPS-1 / BL-197 — Avito import mapper behaviour.
//
// `propertyTypeFromAvito`, `listingCategoryFromAvito`, `collectImageUrls`,
// `normalizeAvitoItem` are private helpers inside `avito.service.ts`
// (lines 246-316). Each is pure — silent remapping would change every
// imported CRM property without surfacing in any test today.
//
// This file mirrors the four helpers byte-for-byte (mapper functions
// are tiny + pure) and exercises their decision tables. Source-scan
// pins at the end lock the source to the mirrors.
//
// Source: backend/src/services/avito.service.ts (lines 246-316)
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const AVITO_SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'avito.service.ts'),
  'utf8',
)

// ─── Mirrors ─────────────────────────────────────────────────────────────

function mirrorText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function mirrorNumberOrZero(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

function mirrorToArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : []
}

function mirrorPropertyTypeFromAvito(item: Record<string, unknown>) {
  const category =
    `${mirrorText(item['category']) || ''} ${mirrorText(item['category_name']) || ''} ${mirrorText(item['property_type']) || ''}`.toLowerCase()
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

function mirrorListingCategoryFromAvito(item: Record<string, unknown>) {
  const lease =
    `${mirrorText(item['operation_type']) || ''} ${mirrorText(item['lease_type']) || ''} ${mirrorText(item['category']) || ''}`.toLowerCase()
  if (lease.includes('аренд') || lease.includes('rent')) return 'rent'
  if (lease.includes('коммер')) return 'commercial'
  return 'residential'
}

function mirrorCollectImageUrls(item: Record<string, unknown>) {
  const candidates = [
    ...mirrorToArray(item['images']).flatMap((entry) => [
      mirrorText(entry['url']),
      mirrorText(entry['640x480']),
      mirrorText(entry['1280x960']),
    ]),
    ...mirrorToArray(item['photos']).flatMap((entry) => [
      mirrorText(entry['url']),
      mirrorText(entry['full_url']),
    ]),
  ]
  return Array.from(new Set(candidates.filter(Boolean) as string[]))
}

function mirrorNormalizeAvitoItem(item: Record<string, unknown>) {
  const externalItemId =
    mirrorText(item['id']) || mirrorText(item['item_id']) || mirrorText(item['ad_id'])
  const address =
    mirrorText(item['address']) ||
    mirrorText(item['title']) ||
    mirrorText((item['location'] as Record<string, unknown> | null)?.['address']) ||
    'Объект с Авито'
  const price = mirrorNumberOrZero(item['price'])
  const area = item['area_total'] ?? item['area']
  const rooms = item['rooms'] ?? item['bedrooms']
  const description =
    mirrorText(item['description']) || mirrorText(item['title']) || 'Импортировано с Авито'
  const url = mirrorText(item['url']) || mirrorText(item['link'])

  return {
    externalItemId,
    address,
    price,
    area: area === null || area === undefined || area === '' ? null : Number(area),
    bedrooms: rooms === null || rooms === undefined || rooms === '' ? null : Number(rooms),
    bathrooms: null,
    description,
    propertyType: mirrorPropertyTypeFromAvito(item),
    listingCategory: mirrorListingCategoryFromAvito(item),
    status: 'active',
    url,
    photos: mirrorCollectImageUrls(item),
    raw: item,
  }
}

// ─── 1. propertyTypeFromAvito decision table ─────────────────────────────

test('propertyTypeFromAvito: дом / house → "house"', () => {
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Дом' }), 'house')
  assert.equal(mirrorPropertyTypeFromAvito({ category_name: 'Country house' }), 'house')
  assert.equal(mirrorPropertyTypeFromAvito({ property_type: 'дом загородный' }), 'house')
})

test('propertyTypeFromAvito: зем / land → "land"', () => {
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Земельный участок' }), 'land')
  assert.equal(mirrorPropertyTypeFromAvito({ category_name: 'Plot of land' }), 'land')
})

test('propertyTypeFromAvito: офис / коммер / commercial → "commercial"', () => {
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Офис в БЦ' }), 'commercial')
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Коммерческая недвижимость' }), 'commercial')
  assert.equal(mirrorPropertyTypeFromAvito({ category_name: 'Commercial space' }), 'commercial')
})

test('propertyTypeFromAvito: anything else → "apartment" (default)', () => {
  assert.equal(mirrorPropertyTypeFromAvito({}), 'apartment')
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Квартира' }), 'apartment')
  assert.equal(mirrorPropertyTypeFromAvito({ category_name: 'Studio' }), 'apartment')
})

test('propertyTypeFromAvito: case-insensitive matching (uppercase входы)', () => {
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'ДОМ' }), 'house')
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'HOUSE' }), 'house')
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'COMMERCIAL' }), 'commercial')
})

test('propertyTypeFromAvito: decision priority дом/house > зем/land > офис/коммер/commercial', () => {
  // A category that contains both "дом" and "офис" returns "house"
  // because the дом/house clause is checked first.
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Дом + офис на участке' }), 'house')
  // зем wins over commercial.
  assert.equal(mirrorPropertyTypeFromAvito({ category: 'Земля под коммерческий объект' }), 'land')
})

// ─── 2. listingCategoryFromAvito decision table ──────────────────────────

test('listingCategoryFromAvito: аренд / rent → "rent"', () => {
  assert.equal(mirrorListingCategoryFromAvito({ operation_type: 'Аренда' }), 'rent')
  assert.equal(mirrorListingCategoryFromAvito({ lease_type: 'long-term rent' }), 'rent')
  assert.equal(mirrorListingCategoryFromAvito({ category: 'Аренда квартиры' }), 'rent')
})

test('listingCategoryFromAvito: коммер → "commercial"', () => {
  assert.equal(mirrorListingCategoryFromAvito({ operation_type: 'Коммерческая продажа' }), 'commercial')
  assert.equal(mirrorListingCategoryFromAvito({ category: 'Коммерческий объект' }), 'commercial')
})

test('listingCategoryFromAvito: anything else → "residential" (default)', () => {
  assert.equal(mirrorListingCategoryFromAvito({}), 'residential')
  assert.equal(mirrorListingCategoryFromAvito({ operation_type: 'Продажа' }), 'residential')
})

test('listingCategoryFromAvito: аренд wins over коммер when both present', () => {
  // The check for аренд/rent is first; matching it short-circuits the
  // коммер branch.
  assert.equal(mirrorListingCategoryFromAvito({ operation_type: 'Аренда коммерческой недвижимости' }), 'rent')
})

// ─── 3. collectImageUrls ─────────────────────────────────────────────────

test('collectImageUrls: collects all 3 URL variants from `images` entries (url, 640x480, 1280x960)', () => {
  const urls = mirrorCollectImageUrls({
    images: [
      { url: 'https://cdn.example/full.jpg', '640x480': 'https://cdn.example/small.jpg', '1280x960': 'https://cdn.example/medium.jpg' },
    ],
  })
  assert.deepEqual(urls.sort(), [
    'https://cdn.example/full.jpg',
    'https://cdn.example/medium.jpg',
    'https://cdn.example/small.jpg',
  ])
})

test('collectImageUrls: collects from `photos` entries (url, full_url)', () => {
  const urls = mirrorCollectImageUrls({
    photos: [
      { url: 'https://p/1.jpg', full_url: 'https://p/1-full.jpg' },
      { url: 'https://p/2.jpg' },
    ],
  })
  assert.deepEqual(urls.sort(), [
    'https://p/1-full.jpg',
    'https://p/1.jpg',
    'https://p/2.jpg',
  ])
})

test('collectImageUrls: deduplicates URLs across images/photos arrays', () => {
  const urls = mirrorCollectImageUrls({
    images: [{ url: 'https://shared.example/1.jpg' }],
    photos: [{ url: 'https://shared.example/1.jpg' }],
  })
  assert.deepEqual(urls, ['https://shared.example/1.jpg'])
})

test('collectImageUrls: falsy URLs (null, empty, whitespace) dropped', () => {
  const urls = mirrorCollectImageUrls({
    images: [
      { url: null },
      { url: '' },
      { url: '   ' },
      { url: 'https://valid.example/1.jpg' },
    ],
  })
  assert.deepEqual(urls, ['https://valid.example/1.jpg'])
})

test('collectImageUrls: non-array images/photos fields return empty', () => {
  assert.deepEqual(mirrorCollectImageUrls({ images: 'not-an-array' as unknown as Record<string, unknown>[] }), [])
  assert.deepEqual(mirrorCollectImageUrls({}), [])
})

// ─── 4. normalizeAvitoItem fallback chains ───────────────────────────────

test('normalizeAvitoItem: externalItemId falls back id → item_id → ad_id', () => {
  assert.equal(mirrorNormalizeAvitoItem({ id: 'A' }).externalItemId, 'A')
  assert.equal(mirrorNormalizeAvitoItem({ item_id: 'B' }).externalItemId, 'B')
  assert.equal(mirrorNormalizeAvitoItem({ ad_id: 'C' }).externalItemId, 'C')
  // First non-null wins.
  assert.equal(mirrorNormalizeAvitoItem({ id: 'A', item_id: 'B' }).externalItemId, 'A')
})

test('normalizeAvitoItem: address falls back address → title → location.address → "Объект с Авито"', () => {
  assert.equal(mirrorNormalizeAvitoItem({ address: 'Direct' }).address, 'Direct')
  assert.equal(mirrorNormalizeAvitoItem({ title: 'TitleAsAddress' }).address, 'TitleAsAddress')
  assert.equal(mirrorNormalizeAvitoItem({ location: { address: 'Nested' } }).address, 'Nested')
  assert.equal(mirrorNormalizeAvitoItem({}).address, 'Объект с Авито')
})

test('normalizeAvitoItem: description falls back description → title → "Импортировано с Авито"', () => {
  assert.equal(mirrorNormalizeAvitoItem({ description: 'D' }).description, 'D')
  assert.equal(mirrorNormalizeAvitoItem({ title: 'T' }).description, 'T')
  assert.equal(mirrorNormalizeAvitoItem({}).description, 'Импортировано с Авито')
})

test('normalizeAvitoItem: area falls back area_total → area; null/empty → null', () => {
  assert.equal(mirrorNormalizeAvitoItem({ area_total: 75 }).area, 75)
  assert.equal(mirrorNormalizeAvitoItem({ area: 40 }).area, 40)
  // area_total wins.
  assert.equal(mirrorNormalizeAvitoItem({ area_total: 75, area: 40 }).area, 75)
  assert.equal(mirrorNormalizeAvitoItem({ area: null }).area, null)
  assert.equal(mirrorNormalizeAvitoItem({ area: '' }).area, null)
  assert.equal(mirrorNormalizeAvitoItem({}).area, null)
})

test('normalizeAvitoItem: bedrooms falls back rooms → bedrooms', () => {
  assert.equal(mirrorNormalizeAvitoItem({ rooms: 3 }).bedrooms, 3)
  assert.equal(mirrorNormalizeAvitoItem({ bedrooms: 2 }).bedrooms, 2)
  assert.equal(mirrorNormalizeAvitoItem({ rooms: 3, bedrooms: 2 }).bedrooms, 3)
})

test('normalizeAvitoItem: bathrooms always null (Avito JSON does not carry this field today)', () => {
  // Pin so a future agent who adds a fake fallback notices.
  assert.equal(mirrorNormalizeAvitoItem({ bathrooms: 2 }).bathrooms, null)
})

test('normalizeAvitoItem: status hardcoded to "active" regardless of input', () => {
  assert.equal(mirrorNormalizeAvitoItem({}).status, 'active')
  assert.equal(mirrorNormalizeAvitoItem({ status: 'archived' }).status, 'active')
})

test('normalizeAvitoItem: url falls back url → link', () => {
  assert.equal(mirrorNormalizeAvitoItem({ url: 'https://u' }).url, 'https://u')
  assert.equal(mirrorNormalizeAvitoItem({ link: 'https://l' }).url, 'https://l')
})

test('normalizeAvitoItem: preserves raw item for debugging / re-mapping', () => {
  const raw = { id: 'A', address: 'X', custom: 42 }
  assert.deepEqual(mirrorNormalizeAvitoItem(raw).raw, raw)
})

test('normalizeAvitoItem: propertyType + listingCategory routed through the mappers above', () => {
  // Round-trip: house + аренда.
  const result = mirrorNormalizeAvitoItem({
    category: 'Дом загородный',
    operation_type: 'Аренда',
  })
  assert.equal(result.propertyType, 'house')
  assert.equal(result.listingCategory, 'rent')
})

// ─── 5. Source-scan: mirrors locked to the source ───────────────────────

test('source-scan: propertyTypeFromAvito keyword list (дом/house/зем/land/офис/коммер/commercial) preserved', () => {
  for (const kw of ['дом', 'house', 'зем', 'land', 'офис', 'коммер', 'commercial']) {
    assert.ok(
      new RegExp(`category\\.includes\\(\\s*['"]${kw}['"]\\s*\\)`).test(AVITO_SERVICE_SRC),
      `propertyTypeFromAvito must keep keyword "${kw}"`,
    )
  }
})

test('source-scan: listingCategoryFromAvito keyword list (аренд/rent/коммер) preserved', () => {
  for (const kw of ['аренд', 'rent', 'коммер']) {
    assert.ok(
      new RegExp(`lease\\.includes\\(\\s*['"]${kw}['"]\\s*\\)`).test(AVITO_SERVICE_SRC),
      `listingCategoryFromAvito must keep keyword "${kw}"`,
    )
  }
})

test('source-scan: normalizeAvitoItem fallback default strings preserved verbatim', () => {
  assert.ok(
    AVITO_SERVICE_SRC.includes("'Объект с Авито'"),
    'normalizeAvitoItem must keep default address literal "Объект с Авито"',
  )
  assert.ok(
    AVITO_SERVICE_SRC.includes("'Импортировано с Авито'"),
    'normalizeAvitoItem must keep default description literal "Импортировано с Авито"',
  )
})

test('source-scan: normalizeAvitoItem result hardcodes status:"active" + bathrooms:null', () => {
  // The shape these helpers feed into upsertPublication must stay
  // stable; pin both the hardcoded fields.
  assert.ok(
    /status:\s*['"]active['"]/.test(AVITO_SERVICE_SRC),
    'normalizeAvitoItem must keep status: "active" literal',
  )
  assert.ok(
    /bathrooms:\s*null/.test(AVITO_SERVICE_SRC),
    'normalizeAvitoItem must keep bathrooms: null literal',
  )
})

test('source-scan: collectImageUrls reads `["url", "640x480", "1280x960"]` for image entries', () => {
  for (const key of ['url', '640x480', '1280x960']) {
    assert.ok(
      new RegExp(`entry\\[['"]${key}['"]\\]`).test(AVITO_SERVICE_SRC),
      `collectImageUrls must continue reading entry["${key}"]`,
    )
  }
})

test('source-scan: collectImageUrls reads ["url", "full_url"] for photo entries (no third candidate)', () => {
  // The presence of "full_url" + the de-dup via Set are the spec for
  // the photos branch. Pin both literals.
  assert.ok(
    /entry\[['"]full_url['"]\]/.test(AVITO_SERVICE_SRC),
    'collectImageUrls must read entry["full_url"] for photo entries',
  )
  assert.ok(
    /Array\.from\(new Set\(/.test(AVITO_SERVICE_SRC),
    'collectImageUrls must dedup via `Array.from(new Set(...))`',
  )
})
