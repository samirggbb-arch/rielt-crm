// TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — PURE mapping from a Telegram property DRAFT (parsed by the
// bot) to the canonical property-create body. No DB / no network / no secrets. The chatId→userId
// resolution and the actual CRM write live in telegram.service.ts (createPropertyFromTelegram), which
// reuses the existing properties.service + validator — NO new property schema/migration.
//
// Enum discipline (prior sale/rent/category bugs): the bot draft's `category` is the property KIND
// (квартира/студия/комната/дом/коммерция) → backend `propertyType` enum; `dealType` (sale/rent) plus
// a commercial kind decides `listingCategory` (residential | rent | commercial). Rent always wins
// listingCategory='rent' so a rent object never leaks into the sale (residential) list.

export type PropertyEnumType = 'apartment' | 'house' | 'commercial' | 'land'
export type ListingCategory = 'residential' | 'rent' | 'commercial'

// Compact property-draft fields the bot sends (only these — never raw CRM data / secrets).
export interface TelegramPropertyDraft {
  dealType?: string // 'sale' | 'rent'
  category?: string // квартира | студия | комната | дом | коммерция
  propertyType?: string // bot format label (e.g. "студия") — used only to enrich the description
  rooms?: number | null
  area?: number | null
  price?: number | null
  pricePeriod?: string | null // 'month' | 'once'
  floor?: number | null
  location?: string | null
  condition?: string | null
  features?: string[]
  rawText?: string
}

// Bot category (property KIND) → canonical propertyType enum. Unknown → 'apartment' (safe default).
const CATEGORY_TO_TYPE: Record<string, PropertyEnumType> = {
  'квартира': 'apartment',
  'студия': 'apartment',
  'комната': 'apartment',
  'дом': 'house',
  'коммерция': 'commercial',
}

export function resolvePropertyType(category: string | undefined): PropertyEnumType {
  return CATEGORY_TO_TYPE[(category ?? '').trim().toLowerCase()] ?? 'apartment'
}

/**
 * Decide the listing category from the deal type + property type. Rent ALWAYS wins 'rent' (so a rent
 * object never appears in the sale/residential list — the prior bug). A commercial SALE → 'commercial';
 * everything else → 'residential'.
 */
export function resolveListingCategory(dealType: string | undefined, propertyType: PropertyEnumType): ListingCategory {
  if ((dealType ?? '').trim().toLowerCase() === 'rent') return 'rent'
  if (propertyType === 'commercial') return 'commercial'
  return 'residential'
}

function buildDescription(d: TelegramPropertyDraft): string | null {
  // Fold details the canonical create service does NOT persist (floor) into the description so nothing
  // is silently lost; add a Telegram-source note (there is no dedicated `source` column → no schema).
  const parts: string[] = []
  if (d.condition) parts.push(`Состояние: ${String(d.condition).trim()}`)
  if (Array.isArray(d.features) && d.features.length) parts.push(`Особенности: ${d.features.join(', ')}`)
  if (d.floor != null) parts.push(`Этаж: ${d.floor}`)
  if (d.rooms != null) parts.push(`Комнат: ${d.rooms}`)
  if ((d.dealType ?? '') === 'rent') parts.push('Аренда (помесячно)')
  parts.push('Источник: Telegram')
  return parts.length ? parts.join('. ') : null
}

export interface MapSuccess {
  ok: true
  body: {
    address: string
    listingCategory: ListingCategory
    propertyType: PropertyEnumType
    price: number
    area: number | null
    bedrooms: number | null
    description: string | null
    status: 'draft'
  }
}
export interface MapFailure {
  ok: false
  code: 'validation_failed'
  missingFields: string[]
}
export type MappedProperty = MapSuccess | MapFailure

/**
 * Map a Telegram property draft into the canonical create body. Returns a structured validation
 * failure (with the canonical missing field keys) when a REQUIRED field (address, price) is absent —
 * the bot keeps the draft and asks for what's missing. Never throws.
 */
export function mapTelegramDraftToProperty(draft: TelegramPropertyDraft | null | undefined): MappedProperty {
  const d = draft && typeof draft === 'object' ? draft : {}
  const propertyType = resolvePropertyType(d.category)
  const listingCategory = resolveListingCategory(d.dealType, propertyType)
  const address = typeof d.location === 'string' ? d.location.trim() : ''
  const price = typeof d.price === 'number' && Number.isFinite(d.price) && d.price > 0 ? d.price : null

  const missingFields: string[] = []
  if (!address) missingFields.push('address')
  if (price == null) missingFields.push('price')
  if (missingFields.length) return { ok: false, code: 'validation_failed', missingFields }

  return {
    ok: true,
    body: {
      address,
      listingCategory,
      propertyType,
      price: price!,
      area: typeof d.area === 'number' && Number.isFinite(d.area) ? d.area : null,
      bedrooms: typeof d.rooms === 'number' && Number.isInteger(d.rooms) && d.rooms >= 0 ? d.rooms : null,
      description: buildDescription(d),
      status: 'draft',
    },
  }
}
