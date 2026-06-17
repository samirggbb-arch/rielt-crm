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

// PROPERTY-LIST-DETAIL-UX-POLISH-1 — single source for the status dropdown so the
// CREATE modal and the EDIT form show the SAME labels the list/quick-view/detail render
// (via `statusLabel`). Rent-context overrides mirror that display helper exactly
// (Сдаётся / Занято / Освобождается); everything else is the shared `STATUS_LABELS`.
const RENT_STATUS_OVERRIDES: Partial<Record<PropertyStatus, string>> = {
  active: 'Сдаётся',
  reserved: 'Занято',
  sold: 'Освобождается',
}
export function propertyStatusOptions(rentLike: boolean): { value: PropertyStatus; label: string }[] {
  return (['active', 'reserved', 'sold', 'draft', 'archived'] as PropertyStatus[]).map((value) => ({
    value,
    label: (rentLike && RENT_STATUS_OVERRIDES[value]) || STATUS_LABELS[value],
  }))
}

export const CATEGORY_ORDER: ListingCategory[] = ['residential', 'rent', 'commercial']

export interface CategoryConfig {
  title: string
  shortTitle: string
  subtitle: string
  addLabel: string
  toneClass: string
  rentLike: boolean
}

/**
 * Per-category configuration used by PropertiesListPage (tabs, headers) and
 * CreatePropertyModal (modal title/subtitle/add-label).
 */
export const CATEGORY_CONFIG: Record<ListingCategory, CategoryConfig> = {
  residential: {
    title: 'Жилая недвижимость',
    shortTitle: 'Жилая',
    subtitle: 'квартиры, дома, студии, пентхаусы',
    addLabel: 'Добавить жильё',
    toneClass: '',
    rentLike: false,
  },
  rent: {
    title: 'Аренда',
    shortTitle: 'Аренда',
    subtitle: 'долгосрочная, посуточная, краткосрочная',
    addLabel: 'Добавить аренду',
    toneClass: 'tone-rent',
    rentLike: true,
  },
  commercial: {
    title: 'Коммерческая недвижимость',
    shortTitle: 'Коммерция',
    subtitle: 'офисы, ретейл, склады, производство',
    addLabel: 'Добавить объект',
    toneClass: 'tone-commercial',
    rentLike: false,
  },
}
