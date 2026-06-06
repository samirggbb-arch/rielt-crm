import { supabase, text } from './avito-shared'

// `getAccountByUserId` is duplicated as a private helper here (Option A
// from the BL-207 prompt). The service-side `requireActiveAccount` —
// injected via the DI factory into the import/publish/syncPrice/syncStats
// wrappers — still calls the original copy in avito.service.ts, so the
// helper has to remain there. Option B (export + re-import) was rejected
// because it would expose a private helper just for one new caller and
// expand the public-module surface. Both copies have identical bodies
// and are pinned by source-scan to stay byte-for-byte equal.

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
