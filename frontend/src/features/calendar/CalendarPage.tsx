import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { dealsApi } from '@/api/deals'
import { tasksApi } from '@/api/tasks'
import { MonthView } from './components/MonthView'
import { WeekView } from './components/WeekView'
import { CreateEventModal } from './components/CreateEventModal'
import { GoogleSyncModal } from './components/GoogleSyncModal'
import type { CalendarEvent } from './utils'
import { addDays, startOfWeek, MONTH_NAMES } from './utils'
import { localYMD } from '@/utils/date'
import DealQuickView from '@/features/deals/components/DealQuickView'
import ShowingQuickView from '@/features/deals/components/ShowingQuickView'
import TaskQuickView from '@/features/tasks/components/TaskQuickView'
import type { Deal, DealShowing } from '@/types/deal'
import type { Task } from '@/types/task'
import {
  PageHead,
  GlassControlCluster,
  KpiStrip,
  KpiCube,
  InsightBanner,
  ViewSwitch,
  type ViewSwitchOption,
} from '@/components/comisio'

type ViewMode = 'month' | 'week'
type ExtendedShowing = DealShowing & { deal: Deal }

const VIEW_MODE_OPTIONS: ViewSwitchOption<ViewMode>[] = [
  { id: 'month', label: 'Месяц' },
  { id: 'week', label: 'Неделя' },
]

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
  const navigate = useNavigate()
  const [view, setView] = useState<ViewMode>('month')
  const [currentDate, setCurrentDate] = useState(() => new Date())
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [createModal, setCreateModal] = useState<{ date: string; time?: string } | null>(null)
  const [showGoogleSync, setShowGoogleSync] = useState(false)
  const [quickViewTask, setQuickViewTask] = useState<Task | null>(null)
  const [quickViewDeal, setQuickViewDeal] = useState<Deal | null>(null)
  const [quickViewShowing, setQuickViewShowing] = useState<ExtendedShowing | null>(null)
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

      const [tasksResult, dealsResult] = await Promise.allSettled([
        tasksApi.getAll(),
        dealsApi.getAll(),
      ])

      const loadedTasks = tasksResult.status === 'fulfilled' ? tasksResult.value : []
      const loadedDeals = dealsResult.status === 'fulfilled' ? dealsResult.value.data : []

      setTasks(loadedTasks)
      setDeals(loadedDeals)

      if (tasksResult.status === 'fulfilled') {
        for (const t of loadedTasks) {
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

      if (dealsResult.status === 'fulfilled') {
        for (const d of loadedDeals) {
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
              entityId: s.id,
              dealId: d.id,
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
    } catch {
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

  const handleEventClick = useCallback((event: CalendarEvent) => {
    setQuickViewTask(null)
    setQuickViewDeal(null)
    setQuickViewShowing(null)

    if (event.type === 'task') {
      const task = tasks.find((item) => item.id === event.entityId)
      if (task) setQuickViewTask(task)
      else navigate('/app/tasks')
      return
    }

    if (event.type === 'deal') {
      const deal = deals.find((item) => item.id === event.entityId)
      if (deal) setQuickViewDeal(deal)
      else navigate(`/app/deals/${event.entityId}`)
      return
    }

    const deal = deals.find((item) => item.id === event.dealId)
    const showing = deal?.showings.find((item) => item.id === event.entityId)
    if (deal && showing) {
      setQuickViewShowing({ ...showing, deal })
    } else if (event.dealId) {
      navigate(`/app/deals/${event.dealId}`)
    }
  }, [deals, navigate, tasks])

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

  const periodEvents = useMemo(() => {
    if (view === 'week') {
      const from = localYMD(monday)
      const to = localYMD(addDays(monday, 6))
      return events.filter((event) => event.date >= from && event.date <= to)
    }

    const from = localYMD(new Date(year, month, 1))
    const to = localYMD(new Date(year, month + 1, 0))
    return events.filter((event) => event.date >= from && event.date <= to)
  }, [events, monday, month, view, year])

  const periodEmpty = !loading && !loadError && periodEvents.length === 0
  const periodCreateDate = view === 'month'
    ? localYMD(new Date(year, month, 1))
    : localYMD(monday)
  const periodEmptyTitle = view === 'month'
    ? 'В этом месяце событий нет'
    : 'На этой неделе событий нет'
  const periodEmptyText = view === 'month'
    ? 'Выберите день в сетке или создайте событие на начало месяца.'
    : 'Выберите свободный слот в сетке или создайте событие на понедельник.'

  const aiText = stats.todayCount > 0
    ? `Сегодня запланировано ${stats.todayCount} событи${stats.todayCount === 1 ? 'е' : 'й'} — проверьте адреса и напоминания`
    : stats.weekCount > 0
      ? `На неделе ${stats.weekCount} событи${stats.weekCount === 1 ? 'е' : 'й'} — держим темп`
      : 'Свободная неделя — самое время запланировать показы'

  return (
    <div className="cal-page">
      {/* ── Page head ── */}
      <PageHead
        crumbs="CRM › Календарь"
        title="Календарь"
        subtitle="Показы, задачи и важные события по сделкам."
        actions={
          <GlassControlCluster>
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
          </GlassControlCluster>
        }
      />

      {/* ── KPI strip ── */}
      <KpiStrip>
        <KpiCube
          label="Сегодня"
          value={stats.todayCount > 0 ? stats.todayCount : '—'}
          delta={stats.todayCount > 0 ? 'событий в дне' : 'свободный день'}
        />
        <KpiCube
          label="На неделе"
          value={stats.weekCount > 0 ? stats.weekCount : '—'}
          delta="показов и задач"
        />
        <KpiCube
          label="Показов всего"
          value={stats.totalShowings > 0 ? stats.totalShowings : '—'}
          delta={stats.doneShowings > 0 ? `${stats.doneShowings} результативных` : 'в выдаче'}
        />
        <KpiCube
          label="Требуют внимания"
          value={stats.cancelledOrRejected > 0 ? stats.cancelledOrRejected : '—'}
          delta={stats.cancelledOrRejected > 0 ? 'отмены / отказы' : 'отмен нет'}
        />
      </KpiStrip>

      {/* ── AI banner ── */}
      <InsightBanner
        actions={
          stats.todayCount > 0 ? (
            <button type="button" className="dk-ai-pill" onClick={goToday}>
              К сегодня →
            </button>
          ) : null
        }
      >
        {aiText}
      </InsightBanner>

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

        <ViewSwitch<ViewMode>
          value={view}
          onChange={switchView}
          options={VIEW_MODE_OPTIONS}
        />
      </div>

      {/* ── View ── */}
      <main className="cal-main">
        <div className="cal-shell">
          {periodEmpty ? (
            <div className="cal-period-empty" role="status" aria-live="polite">
              <div>
                <div className="cal-period-empty-title">{periodEmptyTitle}</div>
                <div className="cal-period-empty-text">{periodEmptyText}</div>
              </div>
              <button
                type="button"
                className="cal-period-empty-btn"
                onClick={() => setCreateModal({ date: periodCreateDate })}
              >
                + Событие
              </button>
            </div>
          ) : null}
          {view === 'month' ? (
            <MonthView
              year={year}
              month={month}
              events={events}
              onDayClick={handleDayClick}
              onEventClick={handleEventClick}
            />
          ) : (
            <WeekView
              monday={monday}
              events={events}
              onSlotClick={(date, time) => setCreateModal({ date, time })}
              onEventClick={handleEventClick}
            />
          )}
        </div>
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

      {quickViewTask ? (
        <TaskQuickView
          task={quickViewTask}
          onClose={() => setQuickViewTask(null)}
          onUpdated={(updated) => {
            setTasks((prev) => prev.map((task) => task.id === updated.id ? updated : task))
            setQuickViewTask(updated)
            setReloadKey((k) => k + 1)
          }}
        />
      ) : null}

      {quickViewDeal ? (
        <DealQuickView
          deal={quickViewDeal}
          onClose={() => setQuickViewDeal(null)}
        />
      ) : null}

      {quickViewShowing ? (
        <ShowingQuickView
          showing={quickViewShowing}
          onClose={() => setQuickViewShowing(null)}
          onUpdated={() => {
            setQuickViewShowing(null)
            setReloadKey((k) => k + 1)
          }}
        />
      ) : null}
    </div>
  )
}
