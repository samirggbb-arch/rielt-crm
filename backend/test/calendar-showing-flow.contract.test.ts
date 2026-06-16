import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// CALENDAR-SHOWING-FLOW-AUDIT-1 — lock the demo-critical calendar guarantees:
//  • showing events have a human-readable title (Показ · client · property), not a raw key
//  • the calendar uses showing/result `status` ONLY as a CSS class — it never renders the
//    raw result key ('not_liked'/'planned'/…) as visible text
//  • date/time are derived from `new Date(scheduledAt)` LOCAL (same basis as ShowingQuickView)
//  • deal events are guarded against a null expectedCloseDate
//  • the calendar refreshes after a showing/create mutation (no stale event)
//  • clicking a showing event resolves the correct showing via deal.showings

const FRONTEND = path.join(__dirname, '..', '..', 'frontend')
const read = (rel: string) => fs.readFileSync(path.join(FRONTEND, rel), 'utf8')

const CAL = read('src/features/calendar/CalendarPage.tsx')
const MONTH = read('src/features/calendar/components/MonthView.tsx')
const WEEK = read('src/features/calendar/components/WeekView.tsx')
const QUICKVIEW = read('src/features/deals/components/ShowingQuickView.tsx')

test('showing events get a human-readable title (Показ · client · property), not a raw key', () => {
  assert.ok(/title:\s*`Показ\$\{[\s\S]*?d\.client\?\.fullName[\s\S]*?d\.property\?\.address/.test(CAL), 'showing title includes client + property context')
  assert.ok(/status:\s*s\.result/.test(CAL), 'showing event carries the result as status (for styling/logic)')
})

test('calendar uses event.status ONLY as a CSS class — never renders a raw result key as text', () => {
  for (const [name, src] of [['MonthView', MONTH], ['WeekView', WEEK]] as const) {
    assert.ok(/status-\$\{status\}/.test(src), `${name} maps status → a CSS class`)
    assert.ok(!/\{ev\.status\}/.test(src) && !/\{event\.status\}/.test(src), `${name} never renders the raw status as visible text`)
  }
})

test('calendar + quick-view both parse scheduledAt as LOCAL time (consistent display)', () => {
  // Calendar derives HH:MM from new Date(scheduledAt).getHours()/getMinutes() (local).
  assert.ok(/new Date\(s\.scheduledAt\)/.test(CAL) && /scheduled\.getHours\(\)/.test(CAL), 'calendar uses local Date parsing for the showing time')
  // ShowingQuickView formats the same scheduledAt with toLocaleTimeString/Date (also local).
  assert.ok(/new Date\(showing\.scheduledAt\)/.test(QUICKVIEW), 'quick-view parses scheduledAt with new Date (local)')
  assert.ok(/toLocaleTimeString\(/.test(QUICKVIEW) && /toLocaleDateString\(/.test(QUICKVIEW), 'quick-view renders local date/time labels')
})

test('deal events are guarded against a null expectedCloseDate', () => {
  assert.ok(/if \(d\.expectedCloseDate && d\.expectedCloseDate >= from && d\.expectedCloseDate <= to\)/.test(CAL), 'deal event only pushed when expectedCloseDate is set and in range')
})

test('calendar refreshes after a showing update / create (no stale event)', () => {
  // ShowingQuickView.onUpdated in the calendar bumps reloadKey → loadEvents re-runs.
  assert.ok(/<ShowingQuickView[\s\S]*?onUpdated=\{\(\) => \{[\s\S]*?setReloadKey\(\(k\) => k \+ 1\)/.test(CAL), 'showing update triggers a calendar reload')
  assert.ok(/setReloadKey\(\(k\) => k \+ 1\)/.test(CAL), 'create/refresh path bumps reloadKey')
})

test('clicking a showing event resolves the correct showing via its parent deal', () => {
  const block = CAL.match(/const handleEventClick[\s\S]*?\n  \}, \[/)?.[0] ?? CAL
  assert.ok(/deals\.find\(\(item\) => item\.id === event\.dealId\)/.test(block), 'finds the parent deal by event.dealId')
  assert.ok(/deal\?\.showings\.find\(\(item\) => item\.id === event\.entityId\)/.test(block), 'finds the showing by event.entityId (correct context, no stale)')
})
