/**
 * Properties feature helpers — shared between PropertyCard and the list view.
 *
 * These derive UI-display data from a `Property` entity. They live in their
 * own module so neither the page nor the card component needs to import the
 * other.
 */

import type { ListingCategory, Property } from '@/types/property'
import { STATUS_LABELS, TYPE_LABELS } from '@/features/properties/constants'

export function getCategory(property: Property): ListingCategory {
  return property.listingCategory ?? (property.propertyType === 'commercial' ? 'commercial' : 'residential')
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
