// OAuth config shared between the moved getOAuthConnectUrl/handleOAuthCallback
// (in avito-oauth.service.ts) and the still-resident refreshAccessToken in
// avito.service.ts. Splitting this off avoids both a circular import (the
// OAuth service no longer imports from avito.service.ts) and a duplicated
// constant/helper. AVITO_API stays in the service file because fetchAvitoToken
// + avitoFetch still own the live API calls; only AVITO_OAUTH_URL moves here
// (only the connect URL consumed it).

export const AVITO_OAUTH_URL = 'https://avito.ru/oauth'

export function getClientId() {
  const id = process.env.AVITO_CLIENT_ID
  if (!id) throw new Error('AVITO_CLIENT_ID_NOT_CONFIGURED')
  return id
}

export function getClientSecret() {
  const secret = process.env.AVITO_CLIENT_SECRET
  if (!secret) throw new Error('AVITO_CLIENT_SECRET_NOT_CONFIGURED')
  return secret
}

export function getOAuthRedirectUri() {
  const base = process.env.PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:5001'
  return `${base.replace(/\/$/, '')}/api/avito/oauth/callback`
}
