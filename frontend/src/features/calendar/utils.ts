export interface CalendarEvent {
  id: string
  title: string
  date: string       // YYYY-MM-DD
  time?: string      // HH:MM – только для задач с временем
  type: 'task' | 'deal' | 'showing'
  status?: string
  priority?: string
  entityId: string   // taskId / dealId / showingId для открытия quick-view
  dealId?: string    // parent deal for showing quick-view
}

// ─── date helpers ────────────────────────────────────────────────────────────

export function toYMD(d: Date) {
  return d.toISOString().slice(0, 10)
}

export function addDays(d: Date, n: number) {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

export function startOfWeek(d: Date) {
  const r = new Date(d)
  const dow = r.getDay() // 0=Sun
  r.setDate(r.getDate() - ((dow + 6) % 7)) // Monday-based
  r.setHours(0, 0, 0, 0)
  return r
}

// Returns 42 days (6 weeks × 7) covering the month of `d`.
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1)
  const startOffset = (first.getDay() + 6) % 7 // Monday-based
  const start = new Date(year, month, 1 - startOffset)
  const days: Date[] = []
  for (let i = 0; i < 42; i++) {
    days.push(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i))
  }
  return days
}

export function weekDays(monday: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

export function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
}

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
]
export const DAY_NAMES_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
export const DAY_NAMES = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье']

// ─── event helpers ────────────────────────────────────────────────────────────

/* CALENDAR-COLORS-POLISH-1 (2026-06-03): legacy bg-blue-500 / bg-blue-400
   replaced with token-based bg-[var(--c-accent)] so event colors follow the
   theme (light / dark). Other semantic colors (red/orange/yellow/green/
   slate/purple/amber) stay as Tailwind anchors — they're category-specific
   and not tied to the brand accent. */
export const PRIORITY_COLORS: Record<string, string> = {
  urgent: 'bg-red-500 text-white',
  high:   'bg-orange-400 text-white',
  medium: 'bg-[var(--c-accent)] text-white',
  low:    'bg-slate-400 text-white',
}

export const DEAL_STATUS_COLORS: Record<string, string> = {
  inquiry: 'bg-[var(--c-accent)] text-white',
  viewing: 'bg-yellow-400 text-white',
  offer:   'bg-orange-400 text-white',
  closed:  'bg-green-500 text-white',
}

export function eventColor(ev: CalendarEvent) {
  if (ev.type === 'showing') return 'bg-amber-500 text-white'
  if (ev.type === 'deal') return DEAL_STATUS_COLORS[ev.status ?? ''] ?? 'bg-purple-500 text-white'
  return PRIORITY_COLORS[ev.priority ?? ''] ?? 'bg-[var(--c-accent)] text-white'
}

// ─── time grid ────────────────────────────────────────────────────────────────

export const GRID_START = 7   // 07:00
export const GRID_END   = 22  // 22:00
export const HOUR_PX    = 64  // px per hour

export function timeToTop(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return ((h! - GRID_START) + (m! / 60)) * HOUR_PX
}

export function topToTime(top: number): string {
  const totalMins = top / HOUR_PX * 60 + GRID_START * 60
  const h = Math.floor(totalMins / 60)
  const m = Math.round(totalMins % 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}
