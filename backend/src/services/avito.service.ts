import crypto from 'crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
export { buildFeedXml } from './avito/avito-feed.service'
import { importItems as importItemsImpl } from './avito/avito-import.service'
import {
  publishProperty as publishPropertyImpl,
  syncPropertyPrice as syncPropertyPriceImpl,
  getPropertyPublication as getPropertyPublicationImpl,
} from './avito/avito-publications.service'
import { syncPropertyStats as syncPropertyStatsImpl } from './avito/avito-stats.service'
import {
  ingestIncomingMessage as ingestIncomingMessageImpl,
  type AvitoIncomingMessageInput,
} from './avito/avito-messages.service'

const AVITO_API = 'https://api.avito.ru'
const AVITO_OAUTH_URL = 'https://avito.ru/oauth'

// ─── helpers ────────────────────────────────────────────────────────────────

// AvitoIncomingMessageInput type moved to ./avito/avito-messages.service
// (AVITO-MESSAGES-EXTRACT-1 / BL-206) and re-imported at the top of this file.
// StatsSummary type moved to ./avito/avito-stats.service
// (AVITO-STATS-EXTRACT-1 / BL-205).

function supabase() {
  if (!isSupabaseConfigured()) throw new Error('SUPABASE_NOT_CONFIGURED')
  const admin = getSupabaseAdmin()
  if (!admin) throw new Error('SUPABASE_NOT_CONFIGURED')
  return admin
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function numberOrZero(value: unknown) {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? n : 0
}

function toIsoOrNow(value?: string | null) {
  const parsed = value ? new Date(value) : new Date()
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString()
}

function toArray(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : []
}

function getClientId() {
  const id = process.env.AVITO_CLIENT_ID
  if (!id) throw new Error('AVITO_CLIENT_ID_NOT_CONFIGURED')
  return id
}

function getClientSecret() {
  const secret = process.env.AVITO_CLIENT_SECRET
  if (!secret) throw new Error('AVITO_CLIENT_SECRET_NOT_CONFIGURED')
  return secret
}

function getOAuthRedirectUri() {
  const base = process.env.PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:5001'
  return `${base.replace(/\/$/, '')}/api/avito/oauth/callback`
}

// ─── token helpers ───────────────────────────────────────────────────────────

async function fetchAvitoToken(params: Record<string, string>) {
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

async function refreshAccessToken(account: Record<string, unknown>) {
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

// ─── Avito API fetch with auto-retry on 401 ──────────────────────────────────

async function avitoFetch(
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

// ─── account queries ─────────────────────────────────────────────────────────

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

// getAccountByFeedToken moved to ./avito/avito-feed.service (AVITO-FEED-EXTRACT-1 / BL-202).

async function requireActiveAccount(userId: string) {
  const account = await getAccountByUserId(userId)
  if (!account || account['is_active'] === false) throw new Error('AVITO_ACCOUNT_NOT_CONFIGURED')
  return account
}

// ─── publication helpers ─────────────────────────────────────────────────────

// upsertPublication + replacePropertyPhotos moved to
// ./avito/avito-import.service (AVITO-IMPORT-SERVICE-EXTRACT-1 / BL-203B).
// publishProperty + syncPropertyPrice + getPropertyPublication moved to
// ./avito/avito-publications.service (AVITO-PUBLICATIONS-EXTRACT-1 / BL-204);
// thin wrappers below preserve the public signatures.

// ─── item normalisation ──────────────────────────────────────────────────────

// propertyTypeFromAvito / listingCategoryFromAvito / collectImageUrls /
// normalizeAvitoItem moved to ./avito/avito-import.mapper
// (AVITO-IMPORT-MAPPER-EXTRACT-1 / BL-203A). importItems body moved to
// ./avito/avito-import.service (BL-203B); a thin wrapper below preserves the
// public `importItems(userId)` signature.

// ─── XML helpers ─────────────────────────────────────────────────────────────
// escapeXml moved to ./avito/avito-xml.utils (AVITO-XML-EXTRACT-1 / BL-201);
// only the feed module imports it directly now.

// ═══════════════════════════════════════════════════════════════════════════════
// Public API
// ═══════════════════════════════════════════════════════════════════════════════

// ─── OAuth ───────────────────────────────────────────────────────────────────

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

export async function handleOAuthCallback(code: string, state: string) {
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

  const tokens = await fetchAvitoToken({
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

// ─── account status ───────────────────────────────────────────────────────────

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

// ─── import ───────────────────────────────────────────────────────────────────

export async function importItems(userId: string) {
  return importItemsImpl(userId, { requireActiveAccount, avitoFetch })
}

// ─── feed XML ─────────────────────────────────────────────────────────────────
// buildFeedXml moved to ./avito/avito-feed.service (AVITO-FEED-EXTRACT-1 / BL-202);
// re-exported at the top of this file to preserve the public module path.

// ─── publish ──────────────────────────────────────────────────────────────────

export async function publishProperty(userId: string, propertyId: string, apiBaseUrl: string) {
  return publishPropertyImpl(userId, propertyId, apiBaseUrl, { requireActiveAccount, avitoFetch })
}

// ─── sync price ───────────────────────────────────────────────────────────────

export async function syncPropertyPrice(userId: string, propertyId: string) {
  return syncPropertyPriceImpl(userId, propertyId, { requireActiveAccount, avitoFetch })
}

// ─── stats ────────────────────────────────────────────────────────────────────

export async function syncPropertyStats(userId: string, propertyId: string, periodDays: number) {
  return syncPropertyStatsImpl(userId, propertyId, periodDays, { requireActiveAccount, avitoFetch })
}

// ─── publication query ────────────────────────────────────────────────────────

export async function getPropertyPublication(userId: string, propertyId: string) {
  return getPropertyPublicationImpl(userId, propertyId)
}

// ─── incoming messages ────────────────────────────────────────────────────────
// ingestIncomingMessage + findOrCreateClientForIncomingMessage moved to
// ./avito/avito-messages.service (AVITO-MESSAGES-EXTRACT-1 / BL-206); the
// thin wrapper below preserves the public signature.

export async function ingestIncomingMessage(input: AvitoIncomingMessageInput) {
  return ingestIncomingMessageImpl(input)
}
