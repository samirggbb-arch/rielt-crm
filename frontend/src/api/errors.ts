import axios from 'axios'

interface ApiErrorPayload {
  error?: unknown
  message?: unknown
  code?: unknown
}

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (!axios.isAxiosError<ApiErrorPayload>(error)) return fallback
  if (!error.response) return 'API-сервер недоступен. Запусти проект из корня командой npm run dev.'

  const payload = error.response?.data
  if (typeof payload?.error === 'string' && payload.error.trim()) {
    return payload.error
  }
  if (typeof payload?.message === 'string' && payload.message.trim()) {
    return payload.message
  }

  return fallback
}

export function getApiErrorStatus(error: unknown) {
  if (!axios.isAxiosError(error)) return undefined
  return error.response?.status
}

/**
 * Reads the stable `code` field from backend error responses (added in AUTH-UX-1).
 * Returns undefined when the request never reached the server, when the response has no body,
 * or when the body has no `code` field. Use this instead of string-matching `error` / `message`.
 */
export function getApiErrorCode(error: unknown): string | undefined {
  if (!axios.isAxiosError<ApiErrorPayload>(error)) return undefined
  const code = error.response?.data?.code
  return typeof code === 'string' && code.trim() ? code : undefined
}
