// Canonical public surface for the Avito service after BL-201..BL-210.
// avito.service.ts has been deleted; controllers import everything from
// here. The thin composition wrappers below bind the DI deps that previously
// lived in avito.service.ts (BL-203B/BL-204/BL-205/BL-206/BL-208 patterns);
// no business logic lives in this barrel.

// ─── Pure re-exports (utility + mapper surfaces) ────────────────────────
export { escapeXml } from './avito-xml.utils'
export { buildFeedXml } from './avito-feed.service'
export {
  propertyTypeFromAvito,
  listingCategoryFromAvito,
  collectImageUrls,
  normalizeAvitoItem,
} from './avito-import.mapper'

// ─── Internal DI deps (composition only — never expose tokens) ──────────
import { requireActiveAccount } from './avito-account.service'
import { fetchAvitoToken, avitoFetch } from './avito-token.service'

// ─── Per-module impls re-imported for DI composition ────────────────────
import {
  getOAuthConnectUrl as getOAuthConnectUrlImpl,
  handleOAuthCallback as handleOAuthCallbackImpl,
} from './avito-oauth.service'
import {
  getAccountStatus as getAccountStatusImpl,
  disconnectAccount as disconnectAccountImpl,
} from './avito-account.service'
import { importItems as importItemsImpl } from './avito-import.service'
import {
  publishProperty as publishPropertyImpl,
  syncPropertyPrice as syncPropertyPriceImpl,
  getPropertyPublication as getPropertyPublicationImpl,
} from './avito-publications.service'
import { syncPropertyStats as syncPropertyStatsImpl } from './avito-stats.service'
import {
  ingestIncomingMessage as ingestIncomingMessageImpl,
  type AvitoIncomingMessageInput,
} from './avito-messages.service'

// ─── Public service surface (controller calls these via avitoService.*) ─

export async function getOAuthConnectUrl(userId: string) {
  return getOAuthConnectUrlImpl(userId)
}

export async function handleOAuthCallback(code: string, state: string) {
  return handleOAuthCallbackImpl(code, state, { fetchAvitoToken })
}

export async function getAccountStatus(userId: string) {
  return getAccountStatusImpl(userId)
}

export async function disconnectAccount(userId: string) {
  return disconnectAccountImpl(userId)
}

export async function importItems(userId: string) {
  return importItemsImpl(userId, { requireActiveAccount, avitoFetch })
}

export async function publishProperty(userId: string, propertyId: string, apiBaseUrl: string) {
  return publishPropertyImpl(userId, propertyId, apiBaseUrl, { requireActiveAccount, avitoFetch })
}

export async function syncPropertyPrice(userId: string, propertyId: string) {
  return syncPropertyPriceImpl(userId, propertyId, { requireActiveAccount, avitoFetch })
}

export async function syncPropertyStats(userId: string, propertyId: string, periodDays: number) {
  return syncPropertyStatsImpl(userId, propertyId, periodDays, { requireActiveAccount, avitoFetch })
}

export async function getPropertyPublication(userId: string, propertyId: string) {
  return getPropertyPublicationImpl(userId, propertyId)
}

export async function ingestIncomingMessage(input: AvitoIncomingMessageInput) {
  return ingestIncomingMessageImpl(input)
}

export type { AvitoIncomingMessageInput }
