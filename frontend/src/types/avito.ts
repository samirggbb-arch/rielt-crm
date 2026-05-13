export interface AvitoAccountStatus {
  connected: boolean
  profileName: string | null
  avitoUserId: string | null
  feedToken: string | null
  hasToken: boolean
}

export interface AvitoPublication {
  id: string
  property_id: string
  external_item_id: string | null
  external_url: string | null
  sync_status: 'draft' | 'imported' | 'feed_ready' | 'published' | 'failed' | 'archived'
  published_at: string | null
  last_error: string | null
  last_sync_at: string | null
  last_price_sync_at: string | null
  last_stats_sync_at: string | null
}

export interface AvitoImportResult {
  importedCount: number
  items: Array<{
    propertyId: string
    externalItemId: string | null
    address: string
  }>
}

export interface AvitoPublishResult {
  publicationId: string
  syncStatus: string
  feedUrl: string
  lastError: string | null
}

export interface AvitoStatsSummary {
  periodDays: number
  views: number
  contacts: number
  favorites: number
  messages: number
  calls: number
  spend: number
}
