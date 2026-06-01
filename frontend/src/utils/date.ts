export const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone

/** YYYY-MM-DD using LOCAL date components (avoids UTC shift from toISOString) */
export function localYMD(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function formatLocalDate(isoString: string | null): string {
  if (!isoString) return 'Не указана'
  return new Date(isoString).toLocaleDateString('ru-RU', {
    timeZone: userTimezone,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatLocalTime(isoString: string): string {
  return new Date(isoString).toLocaleTimeString('ru-RU', {
    timeZone: userTimezone,
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatLocalDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString('ru-RU', {
    timeZone: userTimezone,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Convert datetime-local input value (local time) to UTC ISO string for backend */
export function toUTC(localDateTimeString: string): string {
  return new Date(localDateTimeString).toISOString()
}

/**
 * Compact day + short-month formatting ("02 июн") without trailing period.
 * Matches the format used in QuickViews and Kanban cards.
 */
export function formatShortDateRu(isoString: string | null | undefined): string {
  if (!isoString) return ''
  return new Date(isoString)
    .toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })
    .replace('.', '')
}

/** True when the given ISO timestamp falls on the current local calendar day. */
export function isToday(isoString: string): boolean {
  const d = new Date(isoString)
  const now = new Date()
  return d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate()
}
