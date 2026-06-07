import { supabase, text } from './avito-shared'

// BL-210 consolidation: getAccountByUserId is now the single source of
// truth for the avito_accounts lookup (the BL-207 service-side copy was
// removed when avito.service.ts was deleted). requireActiveAccount is
// exported so the barrel-level DI wrappers (importItems / publishProperty
// / syncPropertyPrice / syncPropertyStats) can inject it.

async function getAccountByUserId(userId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('avito_accounts')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data as Record<string, unknown> | null
}

export async function requireActiveAccount(userId: string) {
  const account = await getAccountByUserId(userId)
  if (!account || account['is_active'] === false) throw new Error('AVITO_ACCOUNT_NOT_CONFIGURED')
  return account
}

export async function disconnectAccount(userId: string) {
  const sb = supabase()
  await sb
    .from('avito_accounts')
    .update({
      is_active: false,
      access_token: null,
      refresh_token: null,
      token_expires_at: null,
    })
    .eq('user_id', userId)
}

export async function getAccountStatus(userId: string) {
  const account = await getAccountByUserId(userId)
  if (!account) {
    return { connected: false, profileName: null, avitoUserId: null, feedToken: null, hasToken: false }
  }
  return {
    connected: Boolean(account['is_active']),
    profileName: text(account['profile_name']),
    avitoUserId: text(account['avito_user_id']),
    feedToken: text(account['feed_token']),
    hasToken: Boolean(text(account['access_token'])),
  }
}
