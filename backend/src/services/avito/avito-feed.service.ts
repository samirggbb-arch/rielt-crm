import { getSupabaseAdmin, isSupabaseConfigured } from '../../utils/supabase'
import { escapeXml } from './avito-xml.utils'

// Local copies of two tiny helpers from avito.service.ts. Inlined here
// instead of shared because BL-202 is the second extraction and only two
// files would share them; a dedicated services/avito/avito-shared.ts
// becomes worthwhile from BL-203 (import extraction) onward.

function supabase() {
  if (!isSupabaseConfigured()) throw new Error('SUPABASE_NOT_CONFIGURED')
  const admin = getSupabaseAdmin()
  if (!admin) throw new Error('SUPABASE_NOT_CONFIGURED')
  return admin
}

function text(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null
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
