import { useRef } from 'react'
import type { CalendarEvent } from '../utils'
import { weekDays, DAY_NAMES_SHORT, GRID_START, GRID_END, HOUR_PX, timeToTop } from '../utils'
import { localYMD } from '@/utils/date'

interface Props {
  monday: Date
  events: CalendarEvent[]
  onSlotClick: (date: string, time: string) => void
  onEventClick: (event: CalendarEvent) => void
}

const HOURS = Array.from({ length: GRID_END - GRID_START }, (_, i) => GRID_START + i)
const TOTAL_HEIGHT = (GRID_END - GRID_START) * HOUR_PX

function getCurrentTimePct() {
  const now = new Date()
  const h = now.getHours()
  const m = now.getMinutes()
  if (h < GRID_START || h >= GRID_END) return null
  return ((h - GRID_START) + m / 60) / (GRID_END - GRID_START)
}

function eventClass(ev: CalendarEvent, prefix: 'cal-event' | 'cal-tevent') {
  const status = (ev.status || '').toLowerCase()
  return `${prefix} cal-event-chip type-${ev.type}${status ? ` status-${status}` : ''}`
}

export function WeekView({ monday, events, onSlotClick, onEventClick }: Props) {
  const today = localYMD(new Date())
  const days = weekDays(monday)
  const nowPct = getCurrentTimePct()
  const gridRef = useRef<HTMLDivElement>(null)

  function allDayEvents(day: Date) {
    const ymd = localYMD(day)
    return events.filter((e) => e.date === ymd && !e.time)
  }

  function timedEvents(day: Date) {
    const ymd = localYMD(day)
    return events.filter((e) => e.date === ymd && !!e.time)
  }

  function handleGridClick(e: React.MouseEvent<HTMLDivElement>, ymd: string) {
    const rect = e.currentTarget.getBoundingClientRect()
    const y = e.clientY - rect.top
    const totalMins = (y / TOTAL_HEIGHT) * (GRID_END - GRID_START) * 60 + GRID_START * 60
    const h = Math.floor(totalMins / 60)
    const m = Math.round((totalMins % 60) / 15) * 15
    const hh = String(Math.min(h, GRID_END - 1)).padStart(2, '0')
    const mm = String(m % 60).padStart(2, '0')
    onSlotClick(ymd, `${hh}:${mm}`)
  }

  return (
    <>
      {/* MOBILE-FIX-1C (M4): mobile-only scroll cue. Hidden on desktop, shown
          on <640px where the week grid uses overflow-x: auto. */}
      <p className="cal-week-hint" role="note">
        Проведите вбок, чтобы увидеть всю неделю.
      </p>
    <div className="cal-week-shell">
      {/* Header */}
      <div className="cal-week-head">
        <div className="cal-week-spacer" />
        {days.map((day) => {
          const ymd = localYMD(day)
          const isToday = ymd === today
          const dow = (day.getDay() + 6) % 7
          return (
            <div key={ymd} className={`cal-week-day${isToday ? ' is-today' : ''}`}>
              <div className="cal-week-day-dow">{DAY_NAMES_SHORT[dow]}</div>
              <div className="cal-week-day-num">{day.getDate()}</div>
            </div>
          )
        })}
      </div>

      {/* All-day strip */}
      <div className="cal-allday">
        <div className="cal-allday-label">весь день</div>
        {days.map((day) => {
          const ymd = localYMD(day)
          const evs = allDayEvents(day)
          return (
            <div key={ymd} className="cal-allday-cell">
              {evs.map((ev) => (
                <button
                  type="button"
                  key={ev.id}
                  onClick={(e) => {
                    e.stopPropagation()
                    onEventClick(ev)
                  }}
                  className={eventClass(ev, 'cal-event')}
                  title={ev.title}
                  aria-label={ev.title}
                >
                  <span className="cal-event-title">{ev.title}</span>
                </button>
              ))}
            </div>
          )
        })}
      </div>

      {/* Scrollable time grid */}
      <div className="cal-grid-scroll" ref={gridRef}>
        <div className="cal-week-grid" style={{ height: `${TOTAL_HEIGHT}px` }}>
          {/* Time labels column */}
          <div className="cal-time-axis">
            {HOURS.map((h) => (
              <div
                key={h}
                className="cal-time-label"
                style={{ top: `${(h - GRID_START) * HOUR_PX}px` }}
              >
                {String(h).padStart(2, '0')}:00
              </div>
            ))}
          </div>

          {/* Day columns */}
          {days.map((day) => {
            const ymd = localYMD(day)
            const isToday = ymd === today
            const evs = timedEvents(day)

            return (
              <div
                key={ymd}
                className={`cal-day-col${isToday ? ' is-today' : ''}`}
                style={{ height: `${TOTAL_HEIGHT}px` }}
                onClick={(e) => handleGridClick(e, ymd)}
              >
                {HOURS.map((h) => (
                  <div
                    key={h}
                    className="cal-hour-line"
                    style={{ top: `${(h - GRID_START) * HOUR_PX}px` }}
                  />
                ))}

                {isToday && nowPct !== null ? (
                  <div className="cal-now-line" style={{ top: `${nowPct * TOTAL_HEIGHT}px` }}>
                    <div className="cal-now-dot" />
                    <div className="cal-now-bar" />
                  </div>
                ) : null}

                {evs.map((ev) => {
                  const top = timeToTop(ev.time!)
                  const height = Math.max(HOUR_PX * 0.75, 28)
                  return (
                    <button
                      type="button"
                      key={ev.id}
                      onClick={(e) => {
                        e.stopPropagation()
                        onEventClick(ev)
                      }}
                      className={eventClass(ev, 'cal-tevent')}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      title={`${ev.time} ${ev.title}`}
                      aria-label={`${ev.time} ${ev.title}`}
                    >
                      <span className="cal-tevent-time">{ev.time}</span>
                      <span className="cal-tevent-title">{ev.title}</span>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
    </>
  )
}
