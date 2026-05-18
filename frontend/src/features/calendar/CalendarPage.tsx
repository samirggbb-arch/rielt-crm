import { useCallback, useEffect, useMemo, useState } from 'react'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import { Button } from '@/components/ui/Button'
import { MonthView } from './components/MonthView'
import { WeekView } from './components/WeekView'
import { CreateEventModal } from './components/CreateEventModal'
import { GoogleSyncModal } from './components/GoogleSyncModal'
import type { CalendarEvent } from './utils'
import { addDays, startOfWeek, MONTH_NAMES } from './utils'
import { localYMD } from '@/utils/date'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'

type ViewMode = 'month' | 'week'

function formatWeekRange(monday: Date): string {
  const sunday = addDays(monday, 6)
  const mDay = monday.getDate()
  const sDay = sunday.getDate()
  const mMon = MONTH_NAMES[monday.getMonth()]
  const sMon = MONTH_NAMES[sunday.getMonth()]
  if (monday.getMonth() === sunday.getMonth()) {
    return `${mDay}–${sDay} ${mMon} ${monday.getFullYear()}`
  }
  return `${mDay} ${mMon} – ${sDay} ${sMon} ${sunday.getFullYear()}`
}

export default function CalendarPage() {
  const today = new Date()
  const [view, setView] = useState<ViewMode>('month')
  const [currentDate, setCurrentDate] = useState(today)   // anchor: 1st of month or Monday of week
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [createModal, setCreateModal] = useState<{ date: string; time?: string } | null>(null)
  const [showGoogleSync, setShowGoogleSync] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const monday = useMemo(() => startOfWeek(currentDate), [currentDate])

  // ─── data loading ───────────────────────────────────────────────────────────
  const loadEvents = useCallback(async () => {
    setLoading(true)
    setLoadError(null)

    try {
      let from: string
      let to: string
      if (view === 'month') {
        from = localYMD(new Date(year, month - 1, 1))
        to   = localYMD(new Date(year, month + 2, 0))
      } else {
        from = localYMD(monday)
        to   = localYMD(addDays(monday, 6))
      }

      const calEvents: CalendarEvent[] = []

      const [tasks, deals] = await Promise.allSettled([
        tasksApi.getAll(),
        dealsApi.getAll(),
      ])

      if (tasks.status === 'fulfilled') {
        for (const t of tasks.value) {
          if (!t.dueAt) continue
          const due = new Date(t.dueAt)
          const dateStr = localYMD(due)
          if (dateStr < from || dateStr > to) continue
          const hasTime = t.dueAt.includes('T') && !t.dueAt.includes('T00:00:00')
          calEvents.push({
            id: `task-${t.id}`,
            entityId: t.id,
            title: t.title,
            date: dateStr,
            time: hasTime ? `${String(due.getHours()).padStart(2,'0')}:${String(due.getMinutes()).padStart(2,'0')}` : undefined,
            type: 'task',
            status: t.status,
            priority: t.priority,
          })
        }
      }

      if (deals.status === 'fulfilled') {
        for (const d of deals.value.data) {
          // deal close date
          if (d.expectedCloseDate && d.expectedCloseDate >= from && d.expectedCloseDate <= to) {
            calEvents.push({
              id: `deal-${d.id}`,
              entityId: d.id,
              title: `Сделка ${Number(d.amount).toLocaleString('ru-RU')} ₽`,
              date: d.expectedCloseDate,
              type: 'deal',
              status: d.status,
            })
          }

          // showings for this deal
          for (const s of d.showings) {
            const scheduled = new Date(s.scheduledAt)
            const dateStr = localYMD(scheduled)
            if (dateStr < from || dateStr > to) continue
            const hasTime = s.scheduledAt.includes('T') && !s.scheduledAt.includes('T00:00:00')
            calEvents.push({
              id: `showing-${s.id}`,
              entityId: d.id,
              title: `Показ${d.client?.fullName ? ` · ${d.client.fullName}` : ''}${d.property?.address ? ` · ${d.property.address}` : ''}`,
              date: dateStr,
              time: hasTime
                ? `${String(scheduled.getHours()).padStart(2, '0')}:${String(scheduled.getMinutes()).padStart(2, '0')}`
                : undefined,
              type: 'showing',
              status: s.result,
            })
          }
        }
      }

      setEvents(calEvents.filter((event) => event.title && event.title.trim().length > 2))
    } catch (err) {
      console.error('Failed to load calendar events', err)
      setEvents([])
      setLoadError('Не удалось загрузить календарь')
    } finally {
      setLoading(false)
    }
  }, [view, year, month, monday, reloadKey])

  useEffect(() => { void loadEvents() }, [loadEvents])

  // ─── navigation ─────────────────────────────────────────────────────────────
  function goBack() {
    if (view === 'month') {
      setCurrentDate(new Date(year, month - 1, 1))
    } else {
      setCurrentDate(addDays(monday, -7))
    }
  }

  function goForward() {
    if (view === 'month') {
      setCurrentDate(new Date(year, month + 1, 1))
    } else {
      setCurrentDate(addDays(monday, 7))
    }
  }

  function goToday() {
    setCurrentDate(today)
  }

  function switchView(v: ViewMode) {
    setView(v)
    if (v === 'week') setCurrentDate(startOfWeek(currentDate))
    else setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth(), 1))
  }

  function handleDayClick(date: string) {
    setCreateModal({ date })
  }

  const titleText = view === 'month'
    ? `${MONTH_NAMES[month]} ${year}`
    : formatWeekRange(monday)

  return (
    <div className="flex h-[calc(100vh-57px)] flex-col bg-white">
      {/* ─── Toolbar ─────────────────────────────────────────────────────── */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2 sm:px-4 sm:py-2.5">
        {/* Navigation */}
        <button
          onClick={goToday}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Сегодня
        </button>
        <div className="flex items-center gap-1">
          <button
            onClick={goBack}
            className="grid h-8 w-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4"><path fillRule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clipRule="evenodd"/></svg>
          </button>
          <button
            onClick={goForward}
            className="grid h-8 w-8 place-items-center rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4"><path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd"/></svg>
          </button>
        </div>

        <h2 className="min-w-[140px] text-sm font-semibold text-gray-900 sm:min-w-[180px] sm:text-base">{titleText}</h2>

        {loading && (
          <span className="text-xs text-gray-400 ml-1">Загрузка...</span>
        )}
        {loadError && !loading && (
          <span className="text-xs font-medium text-rose-500 ml-1">{loadError}</span>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* View switcher */}
        <div className="flex rounded-lg border border-gray-200 overflow-hidden text-sm">
          {(['month', 'week'] as ViewMode[]).map((v) => (
            <button
              key={v}
              onClick={() => switchView(v)}
              className={`px-3 py-1.5 font-medium transition-colors
                ${view === v ? 'bg-[#2D5BFF] text-white' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {v === 'month' ? 'Месяц' : 'Неделя'}
            </button>
          ))}
        </div>

        {/* Legend — hidden on small screens */}
        <div className="calendar-legend hidden sm:flex">
          <span className="leg-item"><span className="leg-dot" style={{ background: '#3B82F6' }} />Задачи</span>
          <span className="leg-item"><span className="leg-dot" style={{ background: '#F59E0B' }} />Показы</span>
          <span className="leg-item"><span className="leg-dot" style={{ background: '#10B981' }} />Встречи</span>
        </div>

        {/* + New event */}
        <Button size="sm" onClick={() => setCreateModal({ date: localYMD(today) })}>
          + Событие
        </Button>

        {/* Google sync — icon-only on mobile */}
        <button
          onClick={() => setShowGoogleSync(true)}
          className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-1.5 text-sm text-gray-600 hover:bg-gray-50 transition-colors sm:px-3"
          title="Синхронизировать с Google"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          <span className="hidden sm:inline">Синхронизировать с Google</span>
        </button>
      </div>

      {/* ─── View ────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-hidden">
        {!loading && events.length === 0 ? (
          <div className="flex h-full items-center justify-center p-8">
            <EmptyState
              icon={EmptyIcons.calendar}
              title="Нет событий"
              text="Показы и задачи появятся здесь"
            />
          </div>
        ) : view === 'month' ? (
          <MonthView
            year={year}
            month={month}
            events={events}
            onDayClick={handleDayClick}
          />
        ) : (
          <WeekView
            monday={monday}
            events={events}
            onSlotClick={(date, time) => setCreateModal({ date, time })}
          />
        )}
      </div>

      {/* ─── Modals ──────────────────────────────────────────────────────── */}
      {createModal && (
        <CreateEventModal
          defaultDate={createModal.date}
          defaultTime={createModal.time}
          onCreated={() => {
            setCreateModal(null)
            setReloadKey((k) => k + 1)
          }}
          onClose={() => setCreateModal(null)}
        />
      )}

      {showGoogleSync && (
        <GoogleSyncModal onClose={() => setShowGoogleSync(false)} />
      )}
    </div>
  )
}
