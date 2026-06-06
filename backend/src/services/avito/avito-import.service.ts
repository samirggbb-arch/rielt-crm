import { supabase, text, toArray } from './avito-shared'
import { normalizeAvitoItem } from './avito-import.mapper'

// importItems depends on two OAuth-coupled helpers (`requireActiveAccount`
// and `avitoFetch`) that must remain in avito.service.ts until the OAuth
// extraction block lands. Passing them as a deps object avoids exporting
// OAuth-adjacent privates from avito.service.ts and avoids a circular
// import. The public path `avitoService.importItems(userId)` is preserved
// by a 3-line wrapper in avito.service.ts.
export type ImportDeps = {
  requireActiveAccount: (userId: string) => Promise<Record<string, unknown>>
  avitoFetch: (
    account: Record<string, unknown>,
    path: string,
    init?: RequestInit,
  ) => Promise<Record<string, unknown>>
}

export async function upsertPublication(input: {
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

export async function importItems(userId: string, deps: ImportDeps) {
  const sb = supabase()
  const account = await deps.requireActiveAccount(userId)
  const response = await deps.avitoFetch(account, `/core/v1/accounts/${account['avito_user_id']}/items`)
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
