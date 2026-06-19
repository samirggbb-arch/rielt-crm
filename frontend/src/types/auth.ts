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
  // AUTH-EMAIL-VERIFICATION-1 — verification status + whether the gate is on.
  emailVerified?: boolean
  verificationRequired?: boolean
  // TESTING ONLY — present when EMAIL_VERIFICATION_DEV_RETURN_LINK is enabled server-side.
  devVerificationLink?: string
}
