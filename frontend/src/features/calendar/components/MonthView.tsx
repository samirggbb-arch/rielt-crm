import type { CalendarEvent } from '../utils'
import { monthGrid, DAY_NAMES_SHORT, eventColor } from '../utils'
import { localYMD } from '@/utils/date'

interface Props {
  year: number
  month: number
  events: CalendarEvent[]
  onDayClick: (date: string) => void
}

export function MonthView({ year, month, events, onDayClick }: Props) {
  const today = localYMD(new Date())
  const days = monthGrid(year, month)
  const weeks: Date[][] = []
  for (let i = 0; i < 42; i += 7) weeks.push(days.slice(i, i + 7))

  // Hide 6th row if it's entirely outside the month
  const visibleWeeks = weeks[5]?.every((d) => d.getMonth() !== month) ? weeks.slice(0, 5) : weeks

  function eventsOnDay(d: Date) {
    const ymd = localYMD(d)
    return events.filter((e) => e.date === ymd)
  }

  return (
    <div className="flex flex-col h-full select-none">
      {/* Day headers */}
      <div className="grid grid-cols-7 border-b border-gray-200">
        {DAY_NAMES_SHORT.map((name) => (
          <div key={name} className="py-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
            {name}
          </div>
        ))}
      </div>

      {/* Weeks */}
      <div className="flex-1 grid" style={{ gridTemplateRows: `repeat(${visibleWeeks.length}, 1fr)` }}>
        {visibleWeeks.map((week, wi) => (
          <div key={wi} className="grid grid-cols-7">
            {week.map((day) => {
              const ymd = localYMD(day)
              const isToday = ymd === today
              const isCurrentMonth = day.getMonth() === month
              const dayEvents = eventsOnDay(day)
              const visible = dayEvents.slice(0, 3)
              const overflow = dayEvents.length - visible.length

              return (
                <div
                  key={ymd}
                  onClick={() => onDayClick(ymd)}
                  className={`relative min-h-[100px] border-b border-r border-gray-100 p-1.5 cursor-pointer transition-colors
                    hover:bg-blue-50/40 last:border-r-0
                    ${!isCurrentMonth ? 'bg-gray-50/60' : 'bg-white'}`}
                >
                  {/* Day number */}
                  <div className="flex justify-end mb-1">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium
                        ${isToday ? 'bg-[#2D5BFF] text-white' : isCurrentMonth ? 'text-gray-700' : 'text-gray-400'}`}
                    >
                      {day.getDate()}
                    </span>
                  </div>

                  {/* Events */}
                  <div className="flex flex-col gap-0.5">
                    {visible.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => { e.stopPropagation() }}
                        className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium leading-4 ${eventColor(ev)}`}
                        title={ev.title}
                      >
                        {ev.time && <span className="opacity-75 mr-1">{ev.time}</span>}
                        {ev.title}
                      </div>
                    ))}
                    {overflow > 0 && (
                      <div className="px-1 text-[11px] text-gray-500 font-medium">+{overflow} ещё</div>
                    )}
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
