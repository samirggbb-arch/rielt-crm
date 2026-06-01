/**
 * Money formatting utilities.
 *
 * All helpers guard null/undefined/NaN and return the same fallback string
 * the UI currently shows ('—') so callsite output is byte-for-byte preserved.
 */

const RUB_CURRENCY_FMT = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
})

const RU_PLAIN_FMT = new Intl.NumberFormat('ru-RU')

function isUsableNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Standard money in Russian currency format: `25 000 000 ₽`.
 * Returns '—' for null/undefined/NaN.
 */
export function formatMoney(value: number | null | undefined): string {
  if (!isUsableNumber(value)) return '—'
  return RUB_CURRENCY_FMT.format(value)
}

/**
 * Plain number + ' ₽' suffix (matches Kanban/Property card styling).
 * Returns '—' for null/undefined/NaN.
 */
export function formatCurrencyRub(value: number | null | undefined): string {
  if (!isUsableNumber(value)) return '—'
  return `${RU_PLAIN_FMT.format(value)} ₽`
}

/**
 * Compact display for KPI cubes: `1,5 млн`, `350 тыс`, plain int below 1000.
 * Returns '—' for null/undefined/NaN.
 */
export function formatCompactMoney(value: number | null | undefined): string {
  if (!isUsableNumber(value)) return '—'
  if (value >= 1_000_000) return (value / 1_000_000).toFixed(1).replace('.', ',') + ' млн'
  if (value >= 1_000) return Math.round(value / 1_000) + ' тыс'
  return String(value)
}

/**
 * Price per square meter, rounded to integer. Returns null if either input
 * is missing or area is zero (callers decide how to render the absence).
 */
export function formatPricePerMeter(
  price: number | null | undefined,
  area: number | null | undefined,
): number | null {
  if (!isUsableNumber(price) || !isUsableNumber(area) || area === 0) return null
  return Math.round(price / area)
}
