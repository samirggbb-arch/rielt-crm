/**
 * Number helpers shared across pages.
 *
 * All helpers guard non-finite numbers and use explicit fallbacks so the UI
 * never renders NaN/Infinity.
 */

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * Parse a user-typed number input ("25 000", "1,5", " 3.5 ") into a number,
 * or null if the input is empty. Returns NaN for genuinely invalid input —
 * callers should `Number.isNaN(parsed)` to detect that.
 */
export function parseNumberInput(value: string): number | null {
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  return normalized ? Number(normalized) : null
}

/**
 * Safe percentage: returns `fallback` when denominator is 0 or inputs are
 * non-finite. Result is rounded to integer (matches existing win-rate math).
 */
export function safePercent(
  numerator: number,
  denominator: number,
  fallback = 0,
): number {
  if (!isFiniteNumber(numerator) || !isFiniteNumber(denominator)) return fallback
  if (denominator === 0) return fallback
  return Math.round((numerator / denominator) * 100)
}

/**
 * Safe arithmetic mean of an array, rounded to integer. Returns `fallback`
 * if the array is empty or contains no finite values.
 */
export function safeAverage(values: ReadonlyArray<number>, fallback = 0): number {
  const finite = values.filter(isFiniteNumber)
  if (finite.length === 0) return fallback
  const total = finite.reduce((sum, value) => sum + value, 0)
  return Math.round(total / finite.length)
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!isFiniteNumber(value)) return min
  return Math.min(max, Math.max(min, value))
}
