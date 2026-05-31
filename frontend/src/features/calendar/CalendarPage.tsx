import { useCallback, useEffect, useMemo, useState } from 'react'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import { MonthView } from './components/MonthView'
import { WeekView } from './components/WeekView'
import { CreateEventModal } from './components/CreateEventModal'
import { GoogleSyncModal } from './components/GoogleSyncModal'
import type { CalendarEvent } from './utils'
import { addDays, startOfWeek, MONTH_NAMES } from './utils'
import { localYMD } from '@/utils/date'
import { EmptyState, EmptyIcons } from '@/components/EmptyState'

type ViewMode = 'month' | 'week'

function Icon({ children, className = 'h-4 w-4' }: { children: React.ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {children}
    </svg>
  )
}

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
  const [view, setView] = useState<ViewMode>('month')
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [createModal, setCreateModal] = useState<{ date: string; time?: string } | null>(null)
  const [showGoogleSync, setShowGoogleSync] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const monday = useMemo(() => startOfWeek(currentDate), [currentDate])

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

  function goBack() {
    if (view === 'month') setCurrentDate(new Date(year, month - 1, 1))
    else setCurrentDate(addDays(monday, -7))
  }

  function goForward() {
    if (view === 'month') setCurrentDate(new Date(year, month + 1, 1))
    else setCurrentDate(addDays(monday, 7))
  }

  function goToday() {
    setCurrentDate(new Date())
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

  const stats = useMemo(() => {
    const today = localYMD(new Date())
    const todayDate = new Date()
    const weekStart = startOfWeek(todayDate)
    const weekEnd = addDays(weekStart, 6)
    const weekStartStr = localYMD(weekStart)
    const weekEndStr = localYMD(weekEnd)

    const showings = events.filter((e) => e.type === 'showing')
    const todayCount = events.filter((e) => e.date === today).length
    const weekCount = events.filter((e) => e.date >= weekStartStr && e.date <= weekEndStr).length
    const doneShowings = showings.filter((e) => e.status === 'liked' || e.status === 'offer' || e.status === 'done').length
    const cancelledOrRejected = events.filter((e) => {
      const s = (e.status || '').toLowerCase()
      return s === 'cancelled' || s === 'rejected' || s === 'not_liked'
    }).length

    return { todayCount, weekCount, doneShowings, cancelledOrRejected, totalShowings: showings.length }
  }, [events])

  const aiText = stats.todayCount > 0
    ? `Сегодня запланировано ${stats.todayCount} событи${stats.todayCount === 1 ? 'е' : 'й'} — проверьте адреса и напоминания`
    : stats.weekCount > 0
      ? `На неделе ${stats.weekCount} событи${stats.weekCount === 1 ? 'е' : 'й'} — держим темп`
      : 'Свободная неделя — самое время запланировать показы'

  return (
    <div className="cal-page">
      {/* ── Page head ── */}
      <div className="dk-page-head">
        <div className="dk-page-crumbs">CRM › Календарь</div>
        <div className="dk-page-title-row">
          <div>
            <h1 className="dk-page-h1">Календарь</h1>
            <p style={{ marginTop: 6, fontSize: 13, color: 'var(--c-muted)', maxWidth: 520 }}>
              Показы, задачи и важные события по сделкам.
            </p>
          </div>
          <div className="dk-ctrl-row">
            <button
              type="button"
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="dk-icon-btn"
              title="Обновить"
            >
              <Icon><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></Icon>
            </button>
            <button
              type="button"
              onClick={() => setShowGoogleSync(true)}
              className="dk-icon-btn"
              title="Синхронизировать с Google"
            >
              <Icon><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Icon>
            </button>
            <button
              type="button"
              onClick={() => setCreateModal({ date: localYMD(new Date()) })}
              className="dk-primary-btn"
            >
              <Icon><path d="M12 5v14M5 12h14" /></Icon>
              Событие
            </button>
          </div>
        </div>
      </div>

      {/* ── KPI strip ── */}
      <div className="dk-kpi-strip">
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Сегодня</div>
          <div className="dk-kpi-val">{stats.todayCount > 0 ? stats.todayCount : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.todayCount > 0 ? 'событий в дне' : 'свободный день'}</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">На неделе</div>
          <div className="dk-kpi-val">{stats.weekCount > 0 ? stats.weekCount : '—'}</div>
          <div className="dk-kpi-delta neutral">показов и задач</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Показов всего</div>
          <div className="dk-kpi-val">{stats.totalShowings > 0 ? stats.totalShowings : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.doneShowings > 0 ? `${stats.doneShowings} результативных` : 'в выдаче'}</div>
        </div>
        <div className="dk-kpi-card">
          <div className="dk-kpi-label">Требуют внимания</div>
          <div className="dk-kpi-val">{stats.cancelledOrRejected > 0 ? stats.cancelledOrRejected : '—'}</div>
          <div className="dk-kpi-delta neutral">{stats.cancelledOrRejected > 0 ? 'отмены / отказы' : 'отмен нет'}</div>
        </div>
      </div>

      {/* ── AI banner ── */}
      <div className="dk-ai-banner">
        <span className="dk-ai-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 17l-6.2 4.3 2.4-7.4L2 9.4h7.6z" />
          </svg>
        </span>
        <span className="dk-ai-text">
          <strong>AI-ассистент</strong> {aiText}
        </span>
        <div className="dk-ai-pills">
          {stats.todayCount > 0 ? (
            <button type="button" className="dk-ai-pill" onClick={goToday}>
              К сегодня →
            </button>
          ) : null}
        </div>
      </div>

      {/* ── Calendar toolbar ── */}
      <div className="cal-toolbar">
        <button type="button" onClick={goToday} className="cal-today-btn">Сегодня</button>
        <div className="cal-nav-group">
          <button type="button" onClick={goBack} className="cal-nav-btn" aria-label="Назад">
            <Icon><path d="m15 18-6-6 6-6" /></Icon>
          </button>
          <button type="button" onClick={goForward} className="cal-nav-btn" aria-label="Вперёд">
            <Icon><path d="m9 18 6-6-6-6" /></Icon>
          </button>
        </div>

        <h2 className="cal-title">{titleText}</h2>

        {loading ? <span className="cal-status-text">Загрузка…</span> : null}
        {loadError && !loading ? <span className="cal-status-text is-err">{loadError}</span> : null}

        <div style={{ flex: 1 }} />

        <div className="cal-legend">
          <span className="cal-leg"><span className="cal-leg-dot type-task" />Задачи</span>
          <span className="cal-leg"><span className="cal-leg-dot type-showing" />Показы</span>
          <span className="cal-leg"><span className="cal-leg-dot type-deal" />Сделки</span>
        </div>

        <div className="dk-view-switch">
          {(['month', 'week'] as ViewMode[]).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => switchView(v)}
              className={`dk-view-btn${view === v ? ' active' : ''}`}
            >
              {v === 'month' ? 'Месяц' : 'Неделя'}
            </button>
          ))}
        </div>
      </div>

      {/* ── View ── */}
      <main className="cal-main">
        {!loading && events.length === 0 ? (
          <div className="cal-shell">
            <div className="cal-inline-empty">
              <EmptyState
                icon={EmptyIcons.calendar}
                title="Нет событий"
                text="Показы и задачи появятся здесь"
                buttonText="+ Запланировать"
                onButtonClick={() => setCreateModal({ date: localYMD(new Date()) })}
              />
            </div>
          </div>
        ) : (
          <div className="cal-shell">
            {view === 'month' ? (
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
        )}
      </main>

      {createModal ? (
        <CreateEventModal
          defaultDate={createModal.date}
          defaultTime={createModal.time}
          onCreated={() => {
            setCreateModal(null)
            setReloadKey((k) => k + 1)
          }}
          onClose={() => setCreateModal(null)}
        />
      ) : null}

      {showGoogleSync ? <GoogleSyncModal onClose={() => setShowGoogleSync(false)} /> : null}
    </div>
  )
}
