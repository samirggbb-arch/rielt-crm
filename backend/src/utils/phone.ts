// AI-LEAD-PHONE-NORMALIZED-DEDUPE-1 — deterministic Russian phone normalization for
// duplicate detection. PURE: no I/O, no provider, no ledger. Collapses the common RU
// formats to ONE canonical key so dedupe matches across formatting differences:
//   +7 917 300 30 03 · 8 917 300 30 03 · 7 917 300 30 03 · 917 300 30 03 ·
//   +79173003003 · 89173003003   →   "79173003003"
// Rules (mirrors the existing parsers' canonical +7 form):
//   • 11 digits starting 7 or 8 → "7" + last 10
//   • 10 digits                 → "7" + the 10 (RU national number, e.g. 9XXXXXXXXX)
//   • anything else             → null (NOT safely normalizable → caller keeps existing behavior)

export function normalizeRuPhone(raw: unknown): string | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null
  const digits = String(raw).replace(/\D/g, '')
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return `7${digits.slice(1)}`
  if (digits.length === 10) return `7${digits}`
  return null
}

export interface PhoneClient {
  id: string
  fullName: string
  phone: string | null
}

/**
 * Return the clients whose STORED phone normalizes to the same canonical key as
 * `queryPhone`. Empty when `queryPhone` is not a normalizable RU phone (the caller
 * then falls back to the existing name/substring search). Pure — caller is
 * responsible for user-scoping the `clients` it passes in and for capping the result.
 */
export function matchClientsByNormalizedPhone<T extends PhoneClient>(clients: T[], queryPhone: unknown): T[] {
  const key = normalizeRuPhone(queryPhone)
  if (!key) return []
  return (Array.isArray(clients) ? clients : []).filter((c) => normalizeRuPhone(c.phone) === key)
}
