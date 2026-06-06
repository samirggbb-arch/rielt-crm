import { supabase, text, numberOrZero, toArray } from './avito-shared'

// Same DI factory pattern as BL-203B (import) and BL-204 (publications):
// syncPropertyStats depends on OAuth-coupled helpers (requireActiveAccount
// + avitoFetch) that must remain in avito.service.ts until the OAuth
// extraction block lands. Wrapper in avito.service.ts injects them.
export type StatsDeps = {
  requireActiveAccount: (userId: string) => Promise<Record<string, unknown>>
  avitoFetch: (
    account: Record<string, unknown>,
    path: string,
    init?: RequestInit,
  ) => Promise<Record<string, unknown>>
}

export type StatsSummary = {
  periodDays: number
  views: number
  contacts: number
  favorites: number
  messages: number
  calls: number
  spend: number
}

export async function syncPropertyStats(
  userId: string,
  propertyId: string,
  periodDays: number,
  deps: StatsDeps,
) {
  const sb = supabase()
  const account = await deps.requireActiveAccount(userId)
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

  const response = await deps.avitoFetch(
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
