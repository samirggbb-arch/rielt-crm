import { api } from './axios'
import type { AuthResponse } from '@/types/auth'

export interface LoginPayload { email: string; password: string; rememberMe?: boolean }
export interface RegisterPayload { fullName: string; email: string; password: string; companyName?: string }
export interface ForgotPayload { email: string }
export interface ResetPayload { token: string; newPassword: string }
export interface ChangePasswordPayload { currentPassword: string; newPassword: string }
// Backend has no email-confirmation flow today — register always returns an authenticated
// session. The previous `pending_confirmation` variant was dead code (the API client never
// produced it); dropping it removes a misleading branch from RegisterPage.
export type RegisterResult = { kind: 'authenticated'; auth: AuthResponse }

export const authApi = {
  async login(data: LoginPayload): Promise<AuthResponse> {
    const res = await api.post<AuthResponse>('/auth/login', data)
    return res.data
  },

  async register(data: RegisterPayload): Promise<RegisterResult> {
    const res = await api.post<AuthResponse>('/auth/signup', data)
    return { kind: 'authenticated', auth: res.data }
  },

  async forgotPassword(data: ForgotPayload): Promise<void> {
    await api.post('/auth/forgot-password', data)
  },

  async resetPassword(data: ResetPayload): Promise<void> {
    await api.post('/auth/reset-password', data)
  },

  async changePassword(data: ChangePasswordPayload): Promise<void> {
    await api.post('/auth/change-password', data)
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout')
  },
}
