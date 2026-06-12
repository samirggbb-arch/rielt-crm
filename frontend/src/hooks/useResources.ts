// FRONTEND-SWR-DATA-LAYER-1 — typed, cached-first data hooks built on SWR + the
// existing API client. Each hook returns { data, isLoading, isValidating, error,
// mutate, refresh }. `isLoading` is true ONLY on the first load with no cache;
// `isValidating` flags a background refresh (show a subtle indicator, not a blocker).

import useSWR from 'swr'
import { swrKeys } from '@/lib/swr'
import { propertiesApi } from '@/api/properties'
import { clientsApi } from '@/api/clients'
import { tasksApi } from '@/api/tasks'
import { adminApi } from '@/api/admin'
import type { Property, PropertiesListResponse, PropertiesListParams } from '@/types/property'
import type { Client, ClientsListResponse, ClientsListParams } from '@/types/client'
import type { Task } from '@/types/task'
import type { AdminPaginatedResponse, AdminUserWithBilling, AdminTelegramLogRow } from '@/types/admin'

// ── Properties ──────────────────────────────────────────────────────────────
export function useProperties(filters: PropertiesListParams) {
  const swr = useSWR<PropertiesListResponse>(
    swrKeys.properties.list(filters as Record<string, unknown>),
    () => propertiesApi.getAll(filters).then((r) => r.data),
  )
  return {
    data: swr.data,
    items: swr.data?.data ?? [],
    total: swr.data?.pagination.total ?? 0,
    isLoading: swr.isLoading,
    isValidating: swr.isValidating,
    error: swr.error as unknown,
    mutate: swr.mutate,
    refresh: () => swr.mutate(),
  }
}

export function useProperty(id: string | null | undefined) {
  const swr = useSWR<Property>(
    id ? swrKeys.properties.detail(id) : null,
    () => propertiesApi.getById(id as string).then((r) => r.data),
  )
  return { property: swr.data, isLoading: swr.isLoading, isValidating: swr.isValidating, error: swr.error as unknown, mutate: swr.mutate }
}

// ── Clients ─────────────────────────────────────────────────────────────────
export function useClients(filters: ClientsListParams) {
  const swr = useSWR<ClientsListResponse>(
    swrKeys.clients.list(filters as Record<string, unknown>),
    () => clientsApi.getAll(filters).then((r) => r.data),
  )
  return {
    data: swr.data,
    items: swr.data?.data ?? [],
    total: swr.data?.pagination.total ?? 0,
    isLoading: swr.isLoading,
    isValidating: swr.isValidating,
    error: swr.error as unknown,
    mutate: swr.mutate,
    refresh: () => swr.mutate(),
  }
}

export function useClient(id: string | null | undefined) {
  const swr = useSWR<Client>(
    id ? swrKeys.clients.detail(id) : null,
    () => clientsApi.getById(id as string).then((r) => r.data),
  )
  return { client: swr.data, isLoading: swr.isLoading, isValidating: swr.isValidating, error: swr.error as unknown, mutate: swr.mutate }
}

// ── Tasks (tasksApi.getAll already returns Task[]) ────────────────────────────
export function useTasks() {
  const swr = useSWR<Task[]>(swrKeys.tasks.list(), () => tasksApi.getAll())
  return {
    tasks: swr.data ?? [],
    isLoading: swr.isLoading,
    isValidating: swr.isValidating,
    error: swr.error as unknown,
    mutate: swr.mutate,
    refresh: () => swr.mutate(),
  }
}

// ── Admin ─────────────────────────────────────────────────────────────────────
export function useAdminUsers(filters: { page?: number; limit?: number } = {}) {
  const page = filters.page ?? 1
  const limit = filters.limit ?? 20
  const swr = useSWR<AdminPaginatedResponse<AdminUserWithBilling>>(
    swrKeys.admin.users.list({ page, limit }),
    () => adminApi.listUsers(page, limit).then((r) => r.data),
  )
  return {
    items: swr.data?.items ?? [],
    total: swr.data?.total ?? 0,
    page: swr.data?.page ?? page,
    totalPages: swr.data?.totalPages ?? 0,
    isLoading: swr.isLoading,
    isValidating: swr.isValidating,
    error: swr.error as unknown,
    mutate: swr.mutate,
    refresh: () => swr.mutate(),
  }
}

export function useAdminUserTelegramLogs(
  userId: string | null | undefined,
  filters: { page?: number; limit?: number; handler?: string; routeResult?: string } = {},
) {
  const swr = useSWR<AdminPaginatedResponse<AdminTelegramLogRow>>(
    userId ? swrKeys.admin.userTelegramLogs(userId, filters as Record<string, unknown>) : null,
    () => adminApi.getUserTelegramLogs(userId as string, filters).then((r) => r.data),
  )
  return {
    items: swr.data?.items ?? [],
    total: swr.data?.total ?? 0,
    // undefined until loaded; false → user has no linked Telegram chat (no-link vs no-records).
    telegramLinked: swr.data?.telegramLinked,
    isLoading: swr.isLoading,
    isValidating: swr.isValidating,
    error: swr.error as unknown,
    mutate: swr.mutate,
    refresh: () => swr.mutate(),
  }
}
