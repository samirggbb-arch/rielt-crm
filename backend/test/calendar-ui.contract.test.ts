import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

const REPO_ROOT = path.join(__dirname, '..', '..')
const CALENDAR_ROOT = path.join(REPO_ROOT, 'frontend/src/features/calendar')

function readCalendar(rel: string): string {
  return fs.readFileSync(path.join(CALENDAR_ROOT, rel), 'utf8')
}

function cssBlock(source: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = source.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`))
  assert.ok(match, `${selector} block should exist`)
  return match[1]!
}

test('CalendarPage keeps QuickView opening path for task, showing, and deal events', () => {
  const src = readCalendar('CalendarPage.tsx')

  assert.match(src, /import TaskQuickView from ['"]@\/features\/tasks\/components\/TaskQuickView['"]/)
  assert.match(src, /import DealQuickView from ['"]@\/features\/deals\/components\/DealQuickView['"]/)
  assert.match(src, /import ShowingQuickView from ['"]@\/features\/deals\/components\/ShowingQuickView['"]/)
  assert.match(src, /const handleEventClick = useCallback\(\(event: CalendarEvent\)/)
  assert.match(src, /event\.type === ['"]task['"][\s\S]*setQuickViewTask\(task\)/)
  assert.match(src, /event\.type === ['"]deal['"][\s\S]*setQuickViewDeal\(deal\)/)
  assert.match(src, /event\.dealId[\s\S]*setQuickViewShowing\(\{ \.\.\.showing, deal \}\)/)
  assert.match(src, /navigate\(['"]\/app\/tasks['"]\)/)
  assert.match(src, /navigate\(`\/app\/deals\/\$\{event\.(?:entityId|dealId)\}`\)/)
})

test('Calendar event chips call onEventClick and preserve create-cell propagation behavior', () => {
  const month = readCalendar('components/MonthView.tsx')
  const week = readCalendar('components/WeekView.tsx')

  for (const [name, src] of [['MonthView', month], ['WeekView', week]] as const) {
    assert.match(src, /onEventClick: \(event: CalendarEvent\) => void/, `${name} should accept event click handler`)
    assert.match(src, /<button[\s\S]*className=\{eventClass\(ev/, `${name} event chips should be buttons`)
    assert.match(src, /e\.stopPropagation\(\)[\s\S]*onEventClick\(ev\)/, `${name} chip click should stop parent click and open event`)
    assert.match(src, /className="cal-event-title"/, `${name} should render truncatable event title span`)
    assert.doesNotMatch(src, /style=\{\{[^}]*textOverflow:\s*['"]ellipsis['"]/, `${name} should not rely on inline ellipsis styles`)
  }
})

test('MonthView avoids nested interactive buttons by making day cells role buttons', () => {
  const src = readCalendar('components/MonthView.tsx')

  assert.match(src, /role="button"/)
  assert.match(src, /tabIndex=\{0\}/)
  assert.match(src, /onKeyDown=\{\(e\) => handleDayKeyDown\(e, ymd\)\}/)
  assert.doesNotMatch(src, /<button[\s\S]*className=\{`cal-day/, 'day cell should not be a button containing event buttons')
})

test('calendar.css keeps month and week event chips compact and truncated', () => {
  const css = readCalendar('calendar.css')
  const event = cssBlock(css, '.cal-event')
  const title = cssBlock(css, '.cal-event-title')
  const dayEvents = cssBlock(css, '.cal-day-events')
  const timed = cssBlock(css, '.cal-tevent')
  const timedTitle = cssBlock(css, '.cal-tevent-title')

  for (const [selector, block] of [
    ['.cal-event', event],
    ['.cal-event-title', title],
    ['.cal-tevent', timed],
    ['.cal-tevent-title', timedTitle],
  ] as const) {
    assert.match(block, /overflow:\s*hidden/, `${selector} should hide overflow`)
  }

  assert.match(event, /max-width:\s*100%/)
  assert.match(event, /width:\s*100%/)
  assert.match(event, /height:\s*20px/)
  assert.match(event, /white-space:\s*nowrap/)
  assert.match(event, /min-width:\s*0/)
  assert.match(title, /min-width:\s*0/)
  assert.match(title, /text-overflow:\s*ellipsis/)
  assert.match(dayEvents, /min-width:\s*0/)
  assert.match(dayEvents, /overflow:\s*hidden/)
  assert.match(timed, /max-width:\s*calc\(100% - 4px\)/)
  assert.match(timedTitle, /min-width:\s*0/)
  assert.match(timedTitle, /text-overflow:\s*ellipsis/)
})

test('calendar grid tracks can shrink instead of stretching around long event text', () => {
  const css = readCalendar('calendar.css')

  assert.match(cssBlock(css, '.cal-dow-row'), /grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(cssBlock(css, '.cal-week-row'), /grid-template-columns:\s*repeat\(7,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(cssBlock(css, '.cal-week-head'), /grid-template-columns:\s*56px repeat\(7,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(cssBlock(css, '.cal-allday'), /grid-template-columns:\s*56px repeat\(7,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(cssBlock(css, '.cal-week-grid'), /grid-template-columns:\s*56px repeat\(7,\s*minmax\(0,\s*1fr\)\)/)
  assert.match(cssBlock(css, '.cal-day'), /min-width:\s*0/)
  assert.match(cssBlock(css, '.cal-day-col'), /min-width:\s*0/)
})

test('calendar files avoid native dialogs and console logging', () => {
  const files = [
    'CalendarPage.tsx',
    'components/MonthView.tsx',
    'components/WeekView.tsx',
    'utils.ts',
  ]

  for (const file of files) {
    const src = readCalendar(file)
    assert.doesNotMatch(src, /\b(alert|confirm|prompt)\s*\(/, `${file} should not use native dialogs`)
    assert.doesNotMatch(src, /console\.(log|warn|error)\s*\(/, `${file} should not log from calendar UI`)
  }
})
