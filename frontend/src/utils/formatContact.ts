export function formatPhone(phone?: string | null) {
  if (!phone) return null
  if (phone.startsWith('tg:')) return null
  return phone
}

export function formatEmail(email?: string | null) {
  if (!email) return null
  if (email.includes('@rieltcrm.local')) return null
  if (email.includes('@comisio.local')) return null
  if (email.includes('telegram-')) return null
  return email
}

export function getTelegramId(phone?: string | null, email?: string | null) {
  if (phone?.startsWith('tg:')) return phone.replace(/^tg:/, '').trim()
  const match = email?.match(/telegram-(\d+)-/)
  return match ? match[1] : null
}
