import { useRef } from 'react'
import type { CalendarEvent } from '../utils'
import { weekDays, DAY_NAMES_SHORT, eventColor, GRID_START, GRID_END, HOUR_PX, timeToTop } from '../utils'
import { localYMD } from '@/utils/date'

interface Props {
  monday: Date
  events: CalendarEvent[]
  onSlotClick: (date: string, time: string) => void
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

export function WeekView({ monday, events, onSlotClick }: Props) {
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
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header row */}
      <div className="flex border-b border-gray-200 bg-white z-10 shrink-0">
        <div className="w-14 shrink-0" />
        {days.map((day) => {
          const ymd = localYMD(day)
          const isToday = ymd === today
          const dow = (day.getDay() + 6) % 7
          return (
            <div key={ymd} className="flex-1 text-center py-2 border-l border-gray-100 first:border-l-0">
              <div className="text-xs font-medium text-gray-500 uppercase">{DAY_NAMES_SHORT[dow]}</div>
              <div className={`mx-auto mt-0.5 flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold
                ${isToday ? 'bg-[#2D5BFF] text-white' : 'text-gray-800'}`}>
                {day.getDate()}
              </div>
            </div>
          )
        })}
      </div>

      {/* All-day strip */}
      <div className="flex border-b border-gray-200 bg-gray-50/50 shrink-0 min-h-[32px]">
        <div className="w-14 shrink-0 flex items-center justify-end pr-2">
          <span className="text-[10px] text-gray-400">весь день</span>
        </div>
        {days.map((day) => {
          const ymd = localYMD(day)
          const evs = allDayEvents(day)
          return (
            <div key={ymd} className="flex-1 border-l border-gray-100 first:border-l-0 px-1 py-1 flex flex-col gap-0.5">
              {evs.map((ev) => (
                <div key={ev.id} className={`truncate rounded px-1.5 py-0.5 text-[11px] font-medium leading-4 ${eventColor(ev)}`}>
                  {ev.title}
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {/* Scrollable time grid */}
      <div className="flex-1 overflow-y-auto" ref={gridRef}>
        <div className="flex" style={{ height: `${TOTAL_HEIGHT}px` }}>
          {/* Time labels */}
          <div className="w-14 shrink-0 relative">
            {HOURS.map((h) => (
              <div
                key={h}
                className="absolute right-2 text-[11px] text-gray-400 leading-none -translate-y-2"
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
                className={`flex-1 border-l border-gray-100 first:border-l-0 relative cursor-pointer
                  ${isToday ? 'bg-blue-50/20' : ''}`}
                style={{ height: `${TOTAL_HEIGHT}px` }}
                onClick={(e) => handleGridClick(e, ymd)}
              >
                {/* Hour lines */}
                {HOURS.map((h) => (
                  <div
                    key={h}
                    className="absolute inset-x-0 border-t border-gray-100"
                    style={{ top: `${(h - GRID_START) * HOUR_PX}px` }}
                  />
                ))}

                {/* Current time indicator */}
                {isToday && nowPct !== null && (
                  <div
                    className="absolute inset-x-0 z-10 flex items-center pointer-events-none"
                    style={{ top: `${nowPct * TOTAL_HEIGHT}px` }}
                  >
                    <div className="h-2 w-2 rounded-full bg-red-500 -ml-1 shrink-0" />
                    <div className="flex-1 h-px bg-red-500" />
                  </div>
                )}

                {/* Events */}
                {evs.map((ev) => {
                  const top = timeToTop(ev.time!)
                  const height = Math.max(HOUR_PX * 0.75, 28)
                  return (
                    <div
                      key={ev.id}
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute inset-x-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium overflow-hidden cursor-pointer hover:opacity-90 ${eventColor(ev)}`}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      title={`${ev.time} ${ev.title}`}
                    >
                      <div className="font-semibold leading-tight truncate">{ev.time}</div>
                      <div className="leading-tight truncate opacity-90">{ev.title}</div>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
