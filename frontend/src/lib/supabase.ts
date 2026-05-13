// Supabase removed — authentication is handled by the backend JWT API.
// This file is kept to avoid breaking any lingering imports during migration.
export const isSupabaseConfigured = false
export const supabase = null
export function getAuthenticatedSupabase(): never {
  throw new Error('Supabase has been removed. Use the REST API instead.')
}
