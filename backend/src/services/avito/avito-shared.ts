import { getSupabaseAdmin, isSupabaseConfigured } from '../../utils/supabase'

// Tiny shared helpers used by the extracted Avito modules
// (avito-feed.service.ts, avito-import.mapper.ts, avito-import.service.ts).
// Bodies are byte-for-byte copies of the corresponding private helpers in
// avito.service.ts. The service file keeps its own private copies until a
// future block migrates its remaining callers (~14) — out of scope here.

export function supabase() {
  if (!isSupabaseConfigured()) throw new Error('SUPABASE_NOT_CONFIGURED')
  const admin = getSupabaseAdmin()
  if (!admin) throw new Error('SUPABASE_NOT_CONFIGURED')
  return admin
}

export function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function numberOrZero(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

export function toIsoOrNow(value?: string | null) {
  const parsed = value ? new Date(value) : new Date()
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
}

export function toArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : []
}
