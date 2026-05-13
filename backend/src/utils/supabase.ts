import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Supabase is being phased out. The env vars are intentionally unset.
// All services follow the pattern: if (isSupabaseConfigured() && client) { supabase } else { prisma }
// With these vars absent, every service falls through to the Prisma path.

let authClient: SupabaseClient | null = null
let adminClient: SupabaseClient | null = null

function getEnvConfig() {
  const supabaseUrl = process.env.SUPABASE_URL ?? ''
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY ?? ''
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  return {
    supabaseUrl,
    supabaseAnonKey,
    supabaseServiceRoleKey,
    isConfigured: Boolean(supabaseUrl && supabaseAnonKey && supabaseServiceRoleKey),
  }
}

export function isSupabaseConfigured() {
  return getEnvConfig().isConfigured
}

export function getSupabaseAuth(): SupabaseClient | null {
  const { isConfigured, supabaseUrl, supabaseAnonKey } = getEnvConfig()
  if (!isConfigured) return null
  if (!authClient) {
    authClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return authClient
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const { isConfigured, supabaseUrl, supabaseServiceRoleKey } = getEnvConfig()
  if (!isConfigured) return null
  if (!adminClient) {
    adminClient = createClient(supabaseUrl, supabaseServiceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return adminClient
}
