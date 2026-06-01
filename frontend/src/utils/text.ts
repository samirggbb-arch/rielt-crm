/**
 * Text helpers shared across pages.
 *
 * None of these mutate inputs — callers receive a new string.
 */

/**
 * Collapse all whitespace runs (spaces, newlines, tabs) to single spaces and
 * trim. Used before clamping AI/Telegram parsed text for compact previews.
 */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Truncate `text` to at most `maxLength` characters. When truncation happens,
 * leaves room for the `suffix` so the total length stays ≤ `maxLength`.
 */
export function clampText(text: string, maxLength: number, suffix = '…'): string {
  if (text.length <= maxLength) return text
  const sliceTo = Math.max(0, maxLength - suffix.length)
  return text.slice(0, sliceTo) + suffix
}

/**
 * Compact one-line preview: normalize whitespace, then clamp. Returns empty
 * string for empty/whitespace-only input.
 */
export function previewText(text: string | null | undefined, maxLength: number): string {
  if (!text) return ''
  const normalized = normalizeWhitespace(text)
  if (!normalized) return ''
  return clampText(normalized, maxLength)
}

/**
 * Join string parts with a separator, dropping null/undefined/empty entries.
 * Default separator matches the dot-bullet style used in QuickViews.
 */
export function joinNonEmpty(
  parts: ReadonlyArray<string | null | undefined>,
  separator = ' · ',
): string {
  return parts.filter((part): part is string => !!part && part.length > 0).join(separator)
}

export function hasUsefulText(value: string | null | undefined): boolean {
  if (!value) return false
  return normalizeWhitespace(value).length > 0
}

/**
 * First-letter initials from a name, max 2 letters, uppercase. Returns
 * `fallback` when the name has no letter-bearing tokens (e.g. empty string).
 */
export function initials(name: string, fallback = '—'): string {
  const result = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('')
  return result || fallback
}
