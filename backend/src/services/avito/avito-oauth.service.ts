import crypto from 'crypto'
import { supabase, text } from './avito-shared'
import {
  AVITO_OAUTH_URL,
  getClientId,
  getClientSecret,
  getOAuthRedirectUri,
} from './avito-oauth.config'

// handleOAuthCallback calls fetchAvitoToken which lives in avito.service.ts
// and is bound to refreshAccessToken / avitoFetch (the token-refresh chain).
// Passing it via deps keeps the OAuth service free of OAuth-internal imports
// from the parent module and avoids a circular import. The wrapper in
// avito.service.ts supplies fetchAvitoToken at call time.
export type OAuthDeps = {
  fetchAvitoToken: (params: Record<string, string>) => Promise<{
    accessToken: string
    refreshToken: string
    expiresIn: number
  }>
}

// Same Avito API base URL as in avito.service.ts. Duplicated here because
// avitoFetch + fetchAvitoToken stay in service for the live API calls; this
// constant is consumed only by the profile fetch in handleOAuthCallback.
// Source-scan pins both copies byte-for-byte equal.
const AVITO_API = 'https://api.avito.ru'

export async function getOAuthConnectUrl(userId: string) {
  const state = crypto.randomBytes(24).toString('hex')
  const sb = supabase()

  await sb.from('avito_oauth_states').insert({ state, user_id: userId })

  // Clean up states older than 15 minutes (best-effort, don't throw)
  void sb
    .from('avito_oauth_states')
    .delete()
    .lt('created_at', new Date(Date.now() - 15 * 60 * 1000).toISOString())
    .then(() => null, () => null)

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: getClientId(),
    redirect_uri: getOAuthRedirectUri(),
    scope:
      'autoload:read autoload:write items:info messenger:read messenger:write stats:read user:read',
    state,
  })

  return { url: `${AVITO_OAUTH_URL}?${params.toString()}` }
}

export async function handleOAuthCallback(code: string, state: string, deps: OAuthDeps) {
  const sb = supabase()

  const { data: stateRow, error: stateErr } = await sb
    .from('avito_oauth_states')
    .select('user_id')
    .eq('state', state)
    .maybeSingle()

  if (stateErr || !stateRow) throw new Error('AVITO_INVALID_STATE')

  // One-time use — delete immediately
  await sb.from('avito_oauth_states').delete().eq('state', state)

  const userId = stateRow.user_id as string

  const tokens = await deps.fetchAvitoToken({
    grant_type: 'authorization_code',
    client_id: getClientId(),
    client_secret: getClientSecret(),
    code,
    redirect_uri: getOAuthRedirectUri(),
  })

  const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString()

  // Fetch Avito profile
  const profileRes = await fetch(`${AVITO_API}/core/v1/accounts/self`, {
    headers: { Authorization: `Bearer ${tokens.accessToken}` },
  })
  const profile = (await profileRes.json().catch(() => ({}))) as Record<string, unknown>
  const avitoUserId =
    text(String(profile['id'] ?? '')) ||
    text(profile['avito_user_id']) ||
    `avito-${Date.now()}`
  const profileName = text(profile['name']) || text(profile['profile_name']) || null

  await sb.from('avito_accounts').upsert(
    {
      user_id: userId,
      avito_user_id: avitoUserId,
      profile_name: profileName,
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken,
      token_expires_at: expiresAt,
      is_active: true,
    },
    { onConflict: 'user_id' },
  )

  return { userId, avitoUserId, profileName }
}
