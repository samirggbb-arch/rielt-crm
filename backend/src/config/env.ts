/** Validates required secrets when NODE_ENV=production. Call once at app startup. */
export function validateProductionEnv() {
  if (process.env.NODE_ENV !== 'production') return

  const required = ['JWT_SECRET', 'DATABASE_URL', 'TELEGRAM_BOT_SECRET'] as const
  const missing = required.filter((key) => !process.env[key]?.trim())

  if (missing.length) {
    throw new Error(`Missing required production env: ${missing.join(', ')}`)
  }

  if ((process.env.JWT_SECRET?.length ?? 0) < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters in production')
  }
}
