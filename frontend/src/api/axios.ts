import axios from 'axios'
import { useAuthStore } from '@/store/authStore'
import { showToast } from '@/store/toastStore'
import API_URL from '@/config/api'

export const api = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

const STATUS_MESSAGES: Record<number, string> = {
  400: 'Некорректный запрос',
  403: 'Недостаточно прав',
  404: 'Данные не найдены',
  409: 'Конфликт данных',
  422: 'Ошибка валидации данных',
  429: 'Слишком много запросов, подождите немного',
  500: 'Ошибка сервера, попробуйте позже',
  502: 'Сервер временно недоступен',
  503: 'Сервис недоступен, попробуйте позже',
}

api.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout()
      window.location.href = '/auth/login'
      return Promise.reject(error)
    }

    if (!error.response) {
      showToast('Нет соединения с интернетом')
      return Promise.reject(error)
    }

    const status: number = error.response.status
    const serverMessage: string | undefined =
      error.response.data?.error || error.response.data?.message

    const message =
      typeof serverMessage === 'string' && serverMessage.trim()
        ? serverMessage
        : (STATUS_MESSAGES[status] ?? `Ошибка ${status}`)

    showToast(message)
    return Promise.reject(error)
  },
)
