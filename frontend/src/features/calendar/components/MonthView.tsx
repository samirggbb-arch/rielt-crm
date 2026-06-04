import type { KeyboardEvent } from 'react'
import type { CalendarEvent } from '../utils'
import { monthGrid, DAY_NAMES_SHORT } from '../utils'
import { localYMD } from '@/utils/date'

interface Props {
  year: number
  month: number
  events: CalendarEvent[]
  onDayClick: (date: string) => void
  onEventClick: (event: CalendarEvent) => void
}

function eventClass(ev: CalendarEvent) {
  const status = (ev.status || '').toLowerCase()
  return `cal-event cal-event-chip type-${ev.type}${status ? ` status-${status}` : ''}`
}

export function MonthView({ year, month, events, onDayClick, onEventClick }: Props) {
  const today = localYMD(new Date())
  const days = monthGrid(year, month)
  const weeks: Date[][] = []
  for (let i = 0; i < 42; i += 7) weeks.push(days.slice(i, i + 7))

  const visibleWeeks = weeks[5]?.every((d) => d.getMonth() !== month) ? weeks.slice(0, 5) : weeks

  function eventsOnDay(d: Date) {
    const ymd = localYMD(d)
    return events.filter((e) => e.date === ymd)
  }

  function handleDayKeyDown(e: KeyboardEvent<HTMLDivElement>, date: string) {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    onDayClick(date)
  }

  return (
    <div className="cal-month">
      <div className="cal-dow-row">
        {DAY_NAMES_SHORT.map((name) => (
          <div key={name} className="cal-dow">{name}</div>
        ))}
      </div>

      <div className="cal-weeks" style={{ gridTemplateRows: `repeat(${visibleWeeks.length}, 1fr)` }}>
        {visibleWeeks.map((week, wi) => (
          <div key={wi} className="cal-week-row">
            {week.map((day) => {
              const ymd = localYMD(day)
              const isToday = ymd === today
              const isCurrentMonth = day.getMonth() === month
              const dayEvents = eventsOnDay(day)
              const visible = dayEvents.slice(0, 3)
              const overflow = dayEvents.length - visible.length

              return (
                <div
                  role="button"
                  tabIndex={0}
                  key={ymd}
                  onClick={() => onDayClick(ymd)}
                  onKeyDown={(e) => handleDayKeyDown(e, ymd)}
                  className={`cal-day${isToday ? ' is-today' : ''}${!isCurrentMonth ? ' is-other' : ''}`}
                  aria-label={`Создать событие ${ymd}`}
                >
                  <div className="cal-day-head">
                    <span className="cal-day-num">{day.getDate()}</span>
                  </div>
                  <div className="cal-day-events">
                    {visible.map((ev) => (
                      <button
                        type="button"
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation()
                          onEventClick(ev)
                        }}
                        className={eventClass(ev)}
                        title={ev.title}
                        aria-label={`${ev.time ? `${ev.time} ` : ''}${ev.title}`}
                      >
                        {ev.time ? <span className="cal-event-time">{ev.time}</span> : null}
                        <span className="cal-event-title">{ev.title}</span>
                      </button>
                    ))}
                    {overflow > 0 ? <div className="cal-more">+{overflow} ещё</div> : null}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
