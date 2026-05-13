import axios from 'axios'

interface ApiErrorPayload {
  error?: unknown
  message?: unknown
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
