/**
 * Properties feature helpers — shared between PropertyCard and the list view.
 *
 * These derive UI-display data from a `Property` entity. They live in their
 * own module so neither the page nor the card component needs to import the
 * other.
 */

import type { ListingCategory, Property, PropertyPhoto, PropertyStatus } from '@/types/property'
import { STATUS_LABELS, TYPE_LABELS } from '@/features/properties/constants'

export function getCategory(property: Property): ListingCategory {
  // PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — `listingCategory` is now a persisted,
  // always-present column (residential | rent | commercial); read it directly. The old
  // `type`-derived fallback is dead — the API never returns a property without it.
  return property.listingCategory
}

/**
 * Defensive category match — PropertiesListPage mirrors the backend `listingCategory`
 * filter on the already-fetched page so the visible list and any derived counts stay
 * consistent with the selected tab. Backend filtering is the source of truth; this is a
 * thin client-side echo (rent IS persisted now) — PROPERTY-FILTER-AND-PHOTO-VISIBILITY-FIX-1.
 */
export function matchesCategory(property: Property, category: ListingCategory): boolean {
  return getCategory(property) === category
}

/**
 * Status match. Backend filters by `status` correctly, но использование того же
 * helper-а здесь держит visible list и потенциальные counts derive consistent.
 * Empty string — «Все», passes всё.
 */
export function matchesStatus(property: Property, status: PropertyStatus | ''): boolean {
  if (!status) return true
  return property.status === status
}

/**
 * Normalize a PropertyPhoto в displayable image src. После BL-164 backend
 * хранит data URL в `publicUrl` (== `storagePath`); в случае внешнего storage
 * (future PROPERTY-PHOTO-STORAGE-BACKEND-1) `publicUrl` будет CDN-URL, а
 * `storagePath` — обычный bucket key. Helper делает chain fallback:
 *   publicUrl ?? storagePath
 * Empty / non-string значения отфильтровываются вызывающим кодом.
 */
export function getPhotoSrc(photo: PropertyPhoto): string | null {
  const candidate = photo.publicUrl ?? photo.storagePath
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null
}

export function getRooms(property: Property): string {
  if (getCategory(property) === 'commercial') return property.propertyType === 'land' ? 'Участок' : 'Коммерция'
  if (!property.bedrooms) return property.propertyType === 'apartment' ? 'Студия' : TYPE_LABELS[property.propertyType]
  return `${property.bedrooms}-комн.`
}

export function getPricePerMeter(property: Property): number | null {
  if (!property.area) return null
  return Math.round(property.price / property.area)
}

/**
 * Status label with rent-context overrides (sold → "Освобождается" for rent,
 * etc.). Falls back to the plain `STATUS_LABELS` map otherwise.
 */
export function statusLabel(property: Property, rentLike: boolean): string {
  if (rentLike && property.status === 'active') return 'Сдаётся'
  if (rentLike && property.status === 'reserved') return 'Занято'
  if (rentLike && property.status === 'sold') return 'Освобождается'
  return STATUS_LABELS[property.status]
}
