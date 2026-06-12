// FRONTEND-SWR-DATA-LAYER-1 — centralized SWR config, key conventions, and helpers.
// Cached-first navigation with background revalidation, built on the existing axios
// `api` client (so auth/cookies/401-redirect behavior is preserved). No token exposure.

import type { SWRConfiguration } from 'swr'
import { mutate as globalMutate } from 'swr'
import type { AxiosError } from 'axios'
import { compactParams } from '@/api/query'

function statusOf(err: unknown): number | undefined {
  return (err as AxiosError | undefined)?.response?.status
}

// Default SWR config. Cached-first + quiet background revalidation; auth-aware retry.
export const swrConfig: SWRConfiguration = {
  // Don't hammer the API every time the tab regains focus; revalidate on a throttle instead.
  revalidateOnFocus: true,
  focusThrottleInterval: 30_000,
  revalidateOnReconnect: true,
  revalidateIfStale: true,
  // Show the previously-cached data while a new key/filter revalidates (no flash to empty).
  keepPreviousData: true,
  // Dedupe identical requests fired close together (e.g. mount + focus).
  dedupingInterval: 5_000,
  // Auth-aware retry: never retry 401/403/404 (avoids loops + the axios 401 interceptor
  // already logs out + redirects). Cap transient retries.
  onErrorRetry: (error, _key, _config, revalidate, { retryCount }) => {
    const status = statusOf(error)
    if (status === 401 || status === 403 || status === 404) return
    if (retryCount >= 2) return
    setTimeout(() => revalidate({ retryCount }), 1_000 * (retryCount + 1))
  },
}

// ── Key conventions ───────────────────────────────────────────────────────────
// Array keys → SWR serializes them stably, so identical filters reuse the cache.
// `compactParams` drops undefined/'' so equivalent filter objects share one key.

type Filters = Record<string, unknown> | undefined

export const swrKeys = {
  properties: {
    list: (filters?: Filters) => ['properties:list', compactParams(filters ?? {})] as const,
    detail: (id: string) => ['properties:detail', id] as const,
  },
  clients: {
    list: (filters?: Filters) => ['clients:list', compactParams(filters ?? {})] as const,
    detail: (id: string) => ['clients:detail', id] as const,
  },
  tasks: {
    list: (filters?: Filters) => ['tasks:list', compactParams(filters ?? {})] as const,
  },
  admin: {
    users: {
      list: (filters?: Filters) => ['admin:users:list', compactParams(filters ?? {})] as const,
    },
    userTelegramLogs: (userId: string, filters?: Filters) =>
      ['admin:user-telegram-logs', userId, compactParams(filters ?? {})] as const,
  },
}

/** True if a SWR cache key belongs to the given namespace prefix (for targeted invalidation). */
function keyHasPrefix(key: unknown, prefix: string): boolean {
  return Array.isArray(key) && typeof key[0] === 'string' && key[0] === prefix
}

/** Invalidate (revalidate) every cached entry under a list namespace, e.g. 'properties:list'. */
export function invalidateList(prefix: string) {
  return globalMutate((key) => keyHasPrefix(key, prefix), undefined, { revalidate: true })
}

/** Seed a detail cache entry without a network round-trip (e.g. from a create/update response). */
export function preloadDetail<T>(key: readonly unknown[], data: T) {
  return globalMutate(key, data, { revalidate: false })
}
