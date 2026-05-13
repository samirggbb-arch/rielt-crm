import crypto from 'crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from '../utils/supabase'
import * as clientsService from './clients.service'

const AVITO_API = 'https://api.avito.ru'
const AVITO_OAUTH_URL = 'https://avito.ru/oauth'

// ─── helpers ────────────────────────────────────────────────────────────────

type AvitoIncomingMessageInput = {
  avitoUserId: string
  chatId: string
  messageId: string
  propertyExternalId?: string | null
  propertyId?: string | null
  customerId?: string | null
  customerName?: string | null
  customerPhone?: string | null
  customerEmail?: string | null
  text?: string | null
  sentAt?: string | null
}

type StatsSummary = {
  periodDays: number
  views: number
  contacts: number
  favorites: number
  messages: number
  calls: number
  spend: number
}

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

async function getAccountByFeedToken(feedToken: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('avito_accounts')
    .select('*')
    .eq('feed_token', feedToken)
    .eq('is_active', true)
    .maybeSingle()
  if (error) throw error
  return data as Record<string, unknown> | null
}

async function requireActiveAccount(userId: string) {
  const account = await getAccountByUserId(userId)
  if (!account || account['is_active'] === false) throw new Error('AVITO_ACCOUNT_NOT_CONFIGURED')
  return account
}

// ─── publication helpers ─────────────────────────────────────────────────────

async function upsertPublication(input: {
  userId: string
  propertyId: string
  accountId: string
  externalItemId?: string | null
  externalUrl?: string | null
  syncStatus: string
  publishedAt?: string | null
  lastError?: string | null
  setLastSyncAt?: boolean
}) {
  const sb = supabase()
  const payload: Record<string, unknown> = {
    user_id: input.userId,
    property_id: input.propertyId,
    account_id: input.accountId,
    external_item_id: input.externalItemId ?? null,
    external_url: input.externalUrl ?? null,
    sync_status: input.syncStatus,
    published_at: input.publishedAt ?? null,
    last_error: input.lastError ?? null,
  }
  if (input.setLastSyncAt) payload['last_sync_at'] = new Date().toISOString()

  const { data, error } = await sb
    .from('avito_publications')
    .upsert(payload, { onConflict: 'property_id,account_id' })
    .select('*')
    .single()
  if (error || !data) throw error || new Error('AVITO_PUBLICATION_UPSERT_FAILED')
  return data as Record<string, unknown>
}

async function replacePropertyPhotos(propertyId: string, userId: string, photoUrls: string[]) {
  const sb = supabase()
  await sb.from('property_photos').delete().eq('property_id', propertyId).eq('user_id', userId)
  if (!photoUrls.length) return
  const { error } = await sb.from('property_photos').insert(
    photoUrls.map((url, index) => ({
      property_id: propertyId,
      user_id: userId,
      storage_path: `external:avito:${propertyId}:${index + 1}`,
      public_url: url,
      sort_order: index,
    })),
  )
  if (error) throw error
}

// ─── item normalisation ──────────────────────────────────────────────────────

function propertyTypeFromAvito(item: Record<string, unknown>) {
  const category =
    `${text(item['category']) || ''} ${text(item['category_name']) || ''} ${text(item['property_type']) || ''}`.toLowerCase()
  if (category.includes('дом') || category.includes('house')) return 'house'
  if (category.includes('зем') || category.includes('land')) return 'land'
  if (
    category.includes('офис') ||
    category.includes('коммер') ||
    category.includes('commercial')
  )
    return 'commercial'
  return 'apartment'
}

function listingCategoryFromAvito(item: Record<string, unknown>) {
  const lease =
    `${text(item['operation_type']) || ''} ${text(item['lease_type']) || ''} ${text(item['category']) || ''}`.toLowerCase()
  if (lease.includes('аренд') || lease.includes('rent')) return 'rent'
  if (lease.includes('коммер')) return 'commercial'
  return 'residential'
}

function collectImageUrls(item: Record<string, unknown>) {
  const candidates = [
    ...toArray(item['images']).flatMap((entry) => [
      text(entry['url']),
      text(entry['640x480']),
      text(entry['1280x960']),
    ]),
    ...toArray(item['photos']).flatMap((entry) => [
      text(entry['url']),
      text(entry['full_url']),
    ]),
  ]
  return Array.from(new Set(candidates.filter(Boolean) as string[]))
}

function normalizeAvitoItem(item: Record<string, unknown>) {
  const externalItemId =
    text(item['id']) || text(item['item_id']) || text(item['ad_id'])
  const address =
    text(item['address']) ||
    text(item['title']) ||
    text((item['location'] as Record<string, unknown> | null)?.['address']) ||
    'Объект с Авито'
  const price = numberOrZero(item['price'])
  const area = item['area_total'] ?? item['area']
  const rooms = item['rooms'] ?? item['bedrooms']
  const description =
    text(item['description']) || text(item['title']) || 'Импортировано с Авито'
  const url = text(item['url']) || text(item['link'])

  return {
    externalItemId,
    address,
    price,
    area: area === null || area === undefined || area === '' ? null : Number(area),
    bedrooms: rooms === null || rooms === undefined || rooms === '' ? null : Number(rooms),
    bathrooms: null,
    description,
    propertyType: propertyTypeFromAvito(item),
    listingCategory: listingCategoryFromAvito(item),
    status: 'active',
    url,
    photos: collectImageUrls(item),
    raw: item,
  }
}

// ─── XML helpers ─────────────────────────────────────────────────────────────

function escapeXml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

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
  const sb = supabase()
  const account = await requireActiveAccount(userId)
  const response = await avitoFetch(account, `/core/v1/accounts/${account['avito_user_id']}/items`)
  const items = [
    ...toArray(response['items']),
    ...toArray(response['resources']),
    ...toArray((response['result'] as Record<string, unknown> | null)?.['items']),
  ]

  const imported: Array<{ propertyId: string; externalItemId: string | null; address: string }> = []

  for (const item of items) {
    const normalized = normalizeAvitoItem(item)
    if (!normalized.externalItemId) continue

    const { data: existingPublication } = await sb
      .from('avito_publications')
      .select('id, property_id')
      .eq('user_id', userId)
      .eq('external_item_id', normalized.externalItemId)
      .maybeSingle()

    const propertyPayload = {
      user_id: userId,
      address: normalized.address,
      listing_category: normalized.listingCategory,
      property_type: normalized.propertyType,
      price: normalized.price,
      area: normalized.area,
      bedrooms: normalized.bedrooms,
      bathrooms: normalized.bathrooms,
      description: normalized.description,
      status: normalized.status,
    }

    let propertyId = text(existingPublication?.property_id)
    if (propertyId) {
      const { error } = await sb
        .from('properties')
        .update(propertyPayload)
        .eq('id', propertyId)
        .eq('user_id', userId)
      if (error) throw error
    } else {
      const { data: created, error } = await sb
        .from('properties')
        .insert(propertyPayload)
        .select('id')
        .single()
      if (error || !created) throw error || new Error('AVITO_PROPERTY_CREATE_FAILED')
      propertyId = created.id as string
    }

    await replacePropertyPhotos(propertyId!, userId, normalized.photos)
    await upsertPublication({
      userId,
      propertyId: propertyId!,
      accountId: String(account['id']),
      externalItemId: normalized.externalItemId,
      externalUrl: normalized.url,
      syncStatus: 'imported',
      setLastSyncAt: true,
      publishedAt: new Date().toISOString(),
    })

    imported.push({ propertyId: propertyId!, externalItemId: normalized.externalItemId, address: normalized.address })
  }

  return { importedCount: imported.length, items: imported }
}

// ─── feed XML ─────────────────────────────────────────────────────────────────

export async function buildFeedXml(feedToken: string) {
  const sb = supabase()
  const account = await getAccountByFeedToken(feedToken)
  if (!account) throw new Error('NOT_FOUND')

  const { data: publications, error } = await sb
    .from('avito_publications')
    .select('id, property_id, external_item_id, sync_status')
    .eq('account_id', account['id'])
    .in('sync_status', ['feed_ready', 'published', 'imported'])
    .order('updated_at', { ascending: false })
  if (error) throw error

  const propertyIds = (publications ?? []).map((row) => row.property_id as string)
  const [propertiesResult, photosResult] = await Promise.all([
    propertyIds.length
      ? sb
          .from('properties')
          .select('id, address, description, price, area, bedrooms, property_type')
          .in('id', propertyIds)
      : Promise.resolve({ data: [], error: null }),
    propertyIds.length
      ? sb
          .from('property_photos')
          .select('property_id, public_url, sort_order')
          .in('property_id', propertyIds)
          .order('sort_order', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ])
  if (propertiesResult.error) throw propertiesResult.error
  if (photosResult.error) throw photosResult.error

  const propertyById = new Map(
    (propertiesResult.data ?? []).map((row) => [row.id as string, row as Record<string, unknown>]),
  )
  const photosByPropertyId = new Map<string, Record<string, unknown>[]>()
  for (const photo of (photosResult.data ?? []) as Record<string, unknown>[]) {
    const pid = String(photo['property_id'])
    const current = photosByPropertyId.get(pid) ?? []
    current.push(photo)
    photosByPropertyId.set(pid, current)
  }

  const ads = (publications ?? [])
    .map((row) => {
      const property = propertyById.get(String(row.property_id))
      const photos = photosByPropertyId.get(String(row.property_id)) ?? []
      if (!property) return ''

      const images = photos
        .map((photo) => text(photo['public_url']))
        .filter(Boolean)
        .map((url) => `    <Image url="${escapeXml(url!)}" />`)
        .join('\n')

      return [
        '  <Ad>',
        `    <Id>${escapeXml(text((row as Record<string, unknown>)['external_item_id']) || String(property['id']))}</Id>`,
        `    <Category>${property['property_type'] === 'commercial' ? 'Коммерческая недвижимость' : 'Квартиры'}</Category>`,
        `    <Address>${escapeXml(String(property['address'] || ''))}</Address>`,
        `    <Description>${escapeXml(String(property['description'] || ''))}</Description>`,
        `    <Price>${escapeXml(String(property['price'] || 0))}</Price>`,
        property['area'] ? `    <Square>${escapeXml(String(property['area']))}</Square>` : '',
        property['bedrooms'] ? `    <Rooms>${escapeXml(String(property['bedrooms']))}</Rooms>` : '',
        images ? `    <Images>\n${images}\n    </Images>` : '',
        '  </Ad>',
      ]
        .filter(Boolean)
        .join('\n')
    })
    .filter(Boolean)

  return `<?xml version="1.0" encoding="UTF-8"?>\n<Ads formatVersion="3" target="Avito.ru">\n${ads.join('\n')}\n</Ads>\n`
}

// ─── publish ──────────────────────────────────────────────────────────────────

export async function publishProperty(userId: string, propertyId: string, apiBaseUrl: string) {
  const sb = supabase()
  const account = await requireActiveAccount(userId)
  const { data: property, error } = await sb
    .from('properties')
    .select('id')
    .eq('id', propertyId)
    .eq('user_id', userId)
    .single()
  if (error || !property) throw new Error('NOT_FOUND')

  const feedUrl = `${apiBaseUrl.replace(/\/$/, '')}/api/avito/feed/${account['feed_token']}.xml`
  let lastError: string | null = null
  let syncStatus = 'feed_ready'

  try {
    await avitoFetch(account, `/autoload/v1/accounts/${account['avito_user_id']}/upload`, {
      method: 'POST',
      body: JSON.stringify({ url: feedUrl }),
    })
    syncStatus = 'published'
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'AVITO_UPLOAD_FAILED'
    syncStatus = 'failed'
  }

  const publication = await upsertPublication({
    userId,
    propertyId,
    accountId: String(account['id']),
    syncStatus,
    lastError,
    setLastSyncAt: true,
    publishedAt: syncStatus === 'published' ? new Date().toISOString() : null,
  })

  return { publicationId: publication['id'], syncStatus, feedUrl, lastError }
}

// ─── sync price ───────────────────────────────────────────────────────────────

export async function syncPropertyPrice(userId: string, propertyId: string) {
  const sb = supabase()
  const account = await requireActiveAccount(userId)
  const { data: publication, error: publicationError } = await sb
    .from('avito_publications')
    .select('id, external_item_id, properties(price)')
    .eq('user_id', userId)
    .eq('property_id', propertyId)
    .maybeSingle()
  if (publicationError) throw publicationError
  if (!publication) throw new Error('AVITO_PUBLICATION_NOT_FOUND')

  const property = Array.isArray((publication as Record<string, unknown>)['properties'])
    ? ((publication as Record<string, unknown>)['properties'] as Record<string, unknown>[])[0]
    : ((publication as Record<string, unknown>)['properties'] as Record<string, unknown> | null)
  const externalItemId = text((publication as Record<string, unknown>)['external_item_id'])
  if (!externalItemId || !property) throw new Error('AVITO_PUBLICATION_NOT_FOUND')

  await avitoFetch(account, `/core/v1/items/${externalItemId}/update_price`, {
    method: 'POST',
    body: JSON.stringify({ price: Number(property['price'] ?? 0) }),
  })

  const { error } = await sb
    .from('avito_publications')
    .update({ last_price_sync_at: new Date().toISOString(), last_error: null, sync_status: 'published' })
    .eq('id', publication['id'])
  if (error) throw error

  return { success: true }
}

// ─── stats ────────────────────────────────────────────────────────────────────

export async function syncPropertyStats(userId: string, propertyId: string, periodDays: number) {
  const sb = supabase()
  const account = await requireActiveAccount(userId)
  const { data: publication, error: publicationError } = await sb
    .from('avito_publications')
    .select('id, external_item_id')
    .eq('user_id', userId)
    .eq('property_id', propertyId)
    .maybeSingle()
  if (publicationError) throw publicationError
  if (!publication) throw new Error('AVITO_PUBLICATION_NOT_FOUND')

  const externalItemId = text((publication as Record<string, unknown>)['external_item_id'])
  if (!externalItemId) throw new Error('AVITO_PUBLICATION_NOT_FOUND')

  const response = await avitoFetch(
    account,
    `/stats/v1/accounts/${account['avito_user_id']}/items`,
    {
      method: 'POST',
      body: JSON.stringify({ item_ids: [externalItemId], period: periodDays }),
    },
  )

  const statsItems = [
    ...toArray(response['result']),
    ...toArray(response['items']),
    ...toArray((response['data'] as Record<string, unknown> | null)?.['items']),
  ]
  const stat =
    statsItems.find((item) => text(item['item_id']) === externalItemId) || statsItems[0] || {}
  const today = new Date().toISOString().slice(0, 10)
  const summary: StatsSummary = {
    periodDays,
    views: numberOrZero((stat as Record<string, unknown>)['views']),
    contacts: numberOrZero((stat as Record<string, unknown>)['contacts']),
    favorites: numberOrZero((stat as Record<string, unknown>)['favorites']),
    messages: numberOrZero((stat as Record<string, unknown>)['messages']),
    calls: numberOrZero((stat as Record<string, unknown>)['calls']),
    spend: numberOrZero((stat as Record<string, unknown>)['spend']),
  }

  const { error } = await sb.from('avito_item_stats_daily').upsert(
    {
      user_id: userId,
      publication_id: publication['id'],
      stat_date: today,
      views: summary.views,
      contacts: summary.contacts,
      favorites: summary.favorites,
      messages: summary.messages,
      calls: summary.calls,
      spend: summary.spend,
      raw_payload: stat,
    },
    { onConflict: 'publication_id,stat_date' },
  )
  if (error) throw error

  await sb
    .from('avito_publications')
    .update({ last_stats_sync_at: new Date().toISOString(), last_error: null })
    .eq('id', publication['id'])

  return summary
}

// ─── publication query ────────────────────────────────────────────────────────

export async function getPropertyPublication(userId: string, propertyId: string) {
  const sb = supabase()
  const { data, error } = await sb
    .from('avito_publications')
    .select('*')
    .eq('user_id', userId)
    .eq('property_id', propertyId)
    .maybeSingle()
  if (error) throw error
  return data
}

// ─── incoming messages ────────────────────────────────────────────────────────

async function findOrCreateClientForIncomingMessage(
  userId: string,
  input: AvitoIncomingMessageInput,
) {
  const sb = supabase()
  if (input.customerPhone) {
    const { data } = await sb
      .from('clients')
      .select('*')
      .eq('user_id', userId)
      .eq('phone', input.customerPhone)
      .maybeSingle()
    if (data) return data as Record<string, unknown>
  }

  const fullName = input.customerName?.trim() || 'Клиент с Авито'
  const client = await clientsService.createClient(userId, {
    fullName,
    phone: input.customerPhone || '+7 (000) 000-00-00',
    email: input.customerEmail || `avito-${input.customerId || input.chatId}@rieltcrm.local`,
    status: 'Warm',
    budget: null,
    notes:
      `Источник: Авито\nДиалог: ${input.chatId}\n${input.text ? `Сообщение: ${input.text}` : ''}`.trim(),
  })
  return { id: client.id, full_name: client.fullName }
}

export async function ingestIncomingMessage(input: AvitoIncomingMessageInput) {
  const sb = supabase()
  const { data: account, error: accountError } = await sb
    .from('avito_accounts')
    .select('*')
    .eq('avito_user_id', input.avitoUserId)
    .eq('is_active', true)
    .maybeSingle()
  if (accountError) throw accountError
  if (!account) throw new Error('AVITO_ACCOUNT_NOT_CONFIGURED')

  let publicationId: string | null = null
  let propertyId = input.propertyId ?? null

  if (!propertyId && input.propertyExternalId) {
    const { data: publication } = await sb
      .from('avito_publications')
      .select('id, property_id')
      .eq('account_id', account.id)
      .eq('external_item_id', input.propertyExternalId)
      .maybeSingle()
    publicationId = publication?.id ?? null
    propertyId = publication?.property_id ?? null
  }

  const client = await findOrCreateClientForIncomingMessage(account.user_id as string, input)
  const sentAt = toIsoOrNow(input.sentAt)

  const { data: conversation, error: conversationError } = await sb
    .from('avito_conversations')
    .upsert(
      {
        user_id: account.user_id,
        account_id: account.id,
        publication_id: publicationId,
        property_id: propertyId,
        client_id: client.id,
        avito_chat_id: input.chatId,
        avito_user_id: input.customerId ?? null,
        customer_name: input.customerName ?? null,
        customer_phone: input.customerPhone ?? null,
        customer_email: input.customerEmail ?? null,
        last_message_text: input.text ?? null,
        last_message_at: sentAt,
        unread_count: 1,
      },
      { onConflict: 'avito_chat_id' },
    )
    .select('*')
    .single()
  if (conversationError || !conversation)
    throw conversationError || new Error('AVITO_CONVERSATION_UPSERT_FAILED')

  const { error: messageError } = await sb.from('avito_messages').upsert(
    {
      user_id: account.user_id,
      conversation_id: conversation.id,
      external_message_id: input.messageId,
      direction: 'incoming',
      body: input.text ?? null,
      sent_at: sentAt,
      raw_payload: input,
    },
    { onConflict: 'external_message_id' },
  )
  if (messageError) throw messageError

  return { conversationId: conversation.id, clientId: client.id, propertyId }
}
