import { supabase, text } from './avito-shared'
import { getClientId, getClientSecret } from './avito-oauth.config'

// Avito API base. Duplicated in avito-oauth.service.ts (for the profile
// fetch inside handleOAuthCallback); both copies are pinned byte-for-byte
// equal so a future agent who edits one without the other fails fast.
const AVITO_API = 'https://api.avito.ru'

export async function fetchAvitoToken(params: Record<string, string>) {
  const response = await fetch(`${AVITO_API}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  })
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    const msg =
      text(data['error_description']) ||
      text(data['error']) ||
      `Avito token error ${response.status}`
    throw new Error(msg)
  }
  return {
    accessToken: String(data['access_token']),
    refreshToken: text(data['refresh_token']) ?? '',
    expiresIn: Number(data['expires_in'] ?? 86400),
  }
}

export async function refreshAccessToken(account: Record<string, unknown>) {
  const refreshToken = text(account['refresh_token'])
  if (!refreshToken) throw new Error('AVITO_REFRESH_TOKEN_MISSING')

  const tokens = await fetchAvitoToken({
    grant_type: 'refresh_token',
    client_id: getClientId(),
    client_secret: getClientSecret(),
    refresh_token: refreshToken,
  })

  const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000).toISOString()
  const sb = supabase()
  await sb
    .from('avito_accounts')
    .update({
      access_token: tokens.accessToken,
      refresh_token: tokens.refreshToken || refreshToken,
      token_expires_at: expiresAt,
    })
    .eq('id', account['id'])

  account['access_token'] = tokens.accessToken
  account['refresh_token'] = tokens.refreshToken || refreshToken
  account['token_expires_at'] = expiresAt
}

export async function avitoFetch(
  account: Record<string, unknown>,
  path: string,
  init?: RequestInit,
  _retry = true,
): Promise<Record<string, unknown>> {
  const token = text(account['access_token'])
  if (!token) throw new Error('AVITO_TOKEN_MISSING')

  const response = await fetch(`${AVITO_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  })

  if (response.status === 401 && _retry) {
    await refreshAccessToken(account)
    return avitoFetch(account, path, init, false)
  }

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    const message =
      text(payload['message']) || text(payload['error']) || `Avito API ${response.status}`
    throw new Error(message || 'AVITO_REQUEST_FAILED')
  }
  return payload
}
