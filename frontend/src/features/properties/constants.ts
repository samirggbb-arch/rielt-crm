/**
 * Properties feature constants — shared label maps.
 *
 * NOTE: Rent-context status overrides ("Сдаётся" / "Занято" / "Освобождается")
 * live inline in `PropertiesListPage.statusLabel()` because they depend on
 * the `rentLike` boolean from `CATEGORY_CONFIG`. Centralizing them would
 * just move that branching here without removing it.
 */

import type { ListingCategory, PropertyStatus, PropertyType } from '@/types/property'

export const STATUS_LABELS: Record<PropertyStatus, string> = {
  draft: 'Черновик',
  active: 'Продаётся',
  reserved: 'Бронь',
  sold: 'Продан',
  archived: 'Архив',
}

export const TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Квартира',
  house: 'Дом',
  commercial: 'Коммерция',
  land: 'Участок',
}

export const TYPE_OPTIONS: { value: PropertyType; label: string }[] = [
  { value: 'apartment', label: TYPE_LABELS.apartment },
  { value: 'house', label: TYPE_LABELS.house },
  { value: 'commercial', label: TYPE_LABELS.commercial },
  { value: 'land', label: TYPE_LABELS.land },
]

export const CATEGORY_ORDER: ListingCategory[] = ['residential', 'rent', 'commercial']
