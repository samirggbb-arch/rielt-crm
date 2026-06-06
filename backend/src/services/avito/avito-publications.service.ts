import { supabase, text } from './avito-shared'
import { upsertPublication } from './avito-import.service'

// publishProperty + syncPropertyPrice depend on two OAuth-coupled helpers
// (`requireActiveAccount` and `avitoFetch`) that must remain in
// avito.service.ts until the OAuth extraction block lands. Same DI factory
// pattern as BL-203B: the implementations take a `deps` object;
// avito.service.ts keeps thin wrappers that inject them at call time.
// getPropertyPublication has no OAuth dependency — it still goes through a
// wrapper for symmetry and to keep the contract-test export count stable.
export type PublicationsDeps = {
  requireActiveAccount: (userId: string) => Promise<Record<string, unknown>>
  avitoFetch: (
    account: Record<string, unknown>,
    path: string,
    init?: RequestInit,
  ) => Promise<Record<string, unknown>>
}

export async function publishProperty(
  userId: string,
  propertyId: string,
  apiBaseUrl: string,
  deps: PublicationsDeps,
) {
  const sb = supabase()
  const account = await deps.requireActiveAccount(userId)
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
    await deps.avitoFetch(account, `/autoload/v1/accounts/${account['avito_user_id']}/upload`, {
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

export async function syncPropertyPrice(
  userId: string,
  propertyId: string,
  deps: PublicationsDeps,
) {
  const sb = supabase()
  const account = await deps.requireActiveAccount(userId)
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

  await deps.avitoFetch(account, `/core/v1/items/${externalItemId}/update_price`, {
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
