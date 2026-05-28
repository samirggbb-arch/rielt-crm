export interface AuthUser {
  id: string
  fullName: string
  email: string
  companyName?: string
  avatarUrl?: string
}

export interface AuthResponse {
  user: AuthUser
  token?: string
  expiresIn?: number
}
