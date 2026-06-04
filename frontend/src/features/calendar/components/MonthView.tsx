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
  return `cal-event type-${ev.type}${status ? ` status-${status}` : ''}`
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
                <button
                  type="button"
                  key={ymd}
                  onClick={() => onDayClick(ymd)}
                  className={`cal-day${isToday ? ' is-today' : ''}${!isCurrentMonth ? ' is-other' : ''}`}
                >
                  <div className="cal-day-head">
                    <span className="cal-day-num">{day.getDate()}</span>
                  </div>
                  <div className="cal-day-events">
                    {visible.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation()
                          onEventClick(ev)
                        }}
                        className={eventClass(ev)}
                        title={ev.title}
                      >
                        {ev.time ? <span className="cal-event-time">{ev.time}</span> : null}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.title}</span>
                      </div>
                    ))}
                    {overflow > 0 ? <div className="cal-more">+{overflow} ещё</div> : null}
                  </div>
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
