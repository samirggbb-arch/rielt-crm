import { api } from './axios'

export interface TelegramConnectionStatus {
  connected: boolean
  connection: {
    chatId: string
    username: string | null
    firstName: string | null
    lastName: string | null
    linkedAt: string
  } | null
  botUsername: string | null
  botUrl: string | null
  unavailable?: boolean
}

export interface TelegramLinkToken {
  token: string
  expiresAt: string
  command: string
  botUsername: string | null
  botUrl: string | null
}

export const telegramApi = {
  status: async () => {
    const res = await api.get<TelegramConnectionStatus>('/telegram/connection')
    return res.data
  },
  createToken: async () => {
    const res = await api.post<TelegramLinkToken>('/telegram/link-token')
    return res.data
  },
  revoke: () => api.delete('/telegram/connection'),
}
