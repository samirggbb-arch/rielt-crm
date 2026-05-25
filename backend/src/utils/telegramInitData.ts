import crypto from 'crypto'

export interface ParsedInitData {
  telegramUserId: number
  firstName?: string
  username?: string
  authDate: number
}

const MAX_AGE_SECONDS = 86400 // 24 hours

export function verifyTelegramInitData(rawInitData: string, botToken: string): ParsedInitData {
  if (!rawInitData) throw new Error('MISSING_INIT_DATA')

  const params = new URLSearchParams(rawInitData)

  const receivedHash = params.get('hash')
  if (!receivedHash) throw new Error('MISSING_HASH')
  params.delete('hash')

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n')

  // Telegram HMAC spec:
  //   secret_key = HMAC-SHA256(key="WebAppData", data=botToken) → raw bytes
  //   hash       = HMAC-SHA256(key=secret_key, data=data_check_string) → hex
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest()
  const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex')

  const a = Buffer.from(calculatedHash, 'hex')
  const b = Buffer.from(receivedHash, 'hex')
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new Error('INVALID_TELEGRAM_INIT_DATA')
  }

  const authDate = parseInt(params.get('auth_date') ?? '0', 10)
  if (!authDate) throw new Error('MISSING_AUTH_DATE')

  const ageSeconds = Math.floor(Date.now() / 1000) - authDate
  if (ageSeconds > MAX_AGE_SECONDS) throw new Error('TELEGRAM_INIT_DATA_EXPIRED')

  const userJson = params.get('user')
  if (!userJson) throw new Error('MISSING_USER')

  let user: { id?: number; first_name?: string; username?: string }
  try {
    user = JSON.parse(userJson) as { id?: number; first_name?: string; username?: string }
  } catch {
    throw new Error('INVALID_USER_JSON')
  }

  if (!user.id) throw new Error('MISSING_USER_ID')

  return {
    telegramUserId: user.id,
    firstName: user.first_name,
    username: user.username,
    authDate,
  }
}
