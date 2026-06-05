import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-TEST-GAPS-2 — scheduler behavior tests.
//
// scheduler.ts wires three cron jobs:
//   - showing reminders            '0 * * * *'   (hourly)
//   - no-contact reminders         '0 10 * * *'  (daily 10:00)
//   - property–client matching     '0 9 * * *'   (daily 09:00)
//
// None of the handler bodies are exported (they live inline in
// cron.schedule callbacks), so we mirror their pure date logic here and
// pin the source via source-scan to prevent silent drift. This mirrors
// the project pattern from tasks.controller.test.ts (mapTask mirror).
//
// A future block (SCHEDULER-UNIT-TESTABILITY-1) is planned to extract the
// handler bodies into pure exported functions; until then this file is the
// safety net for refactor.
//
// Source: backend/src/scheduler.ts
// ─────────────────────────────────────────────────────────────────────────────

const SCHEDULER_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'scheduler.ts'),
  'utf8',
)

// ── 1. Tomorrow-window mirror (showing reminders cron) ────────────────────

function mirrorTomorrowWindow(now: Date) {
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const start = new Date(tomorrow)
  start.setHours(0, 0, 0, 0)
  const end = new Date(tomorrow)
  end.setHours(23, 59, 59, 999)
  return { start, end }
}

test('tomorrow-window: start is tomorrow 00:00:00.000 local', () => {
  const now = new Date(2026, 5, 15, 8, 30, 0) // 2026-06-15 08:30 local
  const { start } = mirrorTomorrowWindow(now)
  assert.equal(start.getFullYear(), 2026)
  assert.equal(start.getMonth(), 5) // June (0-indexed)
  assert.equal(start.getDate(), 16)
  assert.equal(start.getHours(), 0)
  assert.equal(start.getMinutes(), 0)
  assert.equal(start.getSeconds(), 0)
  assert.equal(start.getMilliseconds(), 0)
})

test('tomorrow-window: end is tomorrow 23:59:59.999 local', () => {
  const now = new Date(2026, 5, 15, 8, 30, 0)
  const { end } = mirrorTomorrowWindow(now)
  assert.equal(end.getDate(), 16)
  assert.equal(end.getHours(), 23)
  assert.equal(end.getMinutes(), 59)
  assert.equal(end.getSeconds(), 59)
  assert.equal(end.getMilliseconds(), 999)
})

test('tomorrow-window: handles month rollover (last day of month)', () => {
  const now = new Date(2026, 5, 30, 23, 0, 0) // 2026-06-30
  const { start, end } = mirrorTomorrowWindow(now)
  assert.equal(start.getMonth(), 6) // July
  assert.equal(start.getDate(), 1)
  assert.equal(end.getMonth(), 6)
  assert.equal(end.getDate(), 1)
})

test('tomorrow-window: handles year rollover', () => {
  const now = new Date(2026, 11, 31, 12, 0, 0) // 2026-12-31
  const { start, end } = mirrorTomorrowWindow(now)
  assert.equal(start.getFullYear(), 2027)
  assert.equal(start.getMonth(), 0) // January
  assert.equal(start.getDate(), 1)
  assert.equal(end.getFullYear(), 2027)
})

test('tomorrow-window: a showing scheduled at 12:00 tomorrow is selected', () => {
  const now = new Date(2026, 5, 15, 8, 0, 0)
  const { start, end } = mirrorTomorrowWindow(now)
  const showingAt = new Date(2026, 5, 16, 12, 0, 0)
  assert.ok(showingAt >= start && showingAt <= end, 'inside window')
})

test('tomorrow-window: a showing scheduled today (same hour) is NOT selected', () => {
  const now = new Date(2026, 5, 15, 8, 0, 0)
  const { start, end } = mirrorTomorrowWindow(now)
  const showingAt = new Date(2026, 5, 15, 8, 0, 0)
  assert.ok(!(showingAt >= start && showingAt <= end), 'outside window')
})

test('tomorrow-window: a showing scheduled day-after-tomorrow is NOT selected', () => {
  const now = new Date(2026, 5, 15, 8, 0, 0)
  const { start, end } = mirrorTomorrowWindow(now)
  const showingAt = new Date(2026, 5, 17, 12, 0, 0)
  assert.ok(!(showingAt >= start && showingAt <= end))
})

// ── 2. No-contact-reminders mirror (3-day-stale threshold) ────────────────

function mirrorThreeDaysAgo(now: Date) {
  return new Date(now.getTime() - 3 * 86_400_000)
}

test('no-contact: threeDaysAgo is exactly 3 * 86,400,000 ms before now', () => {
  const now = new Date('2026-06-15T10:00:00.000Z')
  const cutoff = mirrorThreeDaysAgo(now)
  assert.equal(now.getTime() - cutoff.getTime(), 3 * 86_400_000)
  // Independent sanity: 3 days = 72 hours = 259200 seconds
  assert.equal((now.getTime() - cutoff.getTime()) / 1000, 259200)
})

test('no-contact: client updated 4 days ago crosses threshold; 2 days ago does not', () => {
  const now = new Date('2026-06-15T10:00:00.000Z')
  const cutoff = mirrorThreeDaysAgo(now)
  const fourDaysAgo = new Date(now.getTime() - 4 * 86_400_000)
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000)
  assert.ok(fourDaysAgo <= cutoff, '4 days ago is stale enough')
  assert.ok(!(twoDaysAgo <= cutoff), '2 days ago is still fresh')
})

// ── 3. Property–client matching mirror (24h window) ───────────────────────

function mirrorSince24h(now: Date) {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000)
}

test('property-matching: since is exactly 24h before now', () => {
  const now = new Date('2026-06-15T09:00:00.000Z')
  const since = mirrorSince24h(now)
  assert.equal(now.getTime() - since.getTime(), 24 * 60 * 60 * 1000)
})

// ── 4. Source-scan invariants — pin cron contract to mirror ───────────────

test('scheduler: hourly cron schedule "0 * * * *" preserved (showing reminders)', () => {
  // If timing changes (e.g. minute drift) reminders fire at unexpected
  // intervals. Pin the literal — owner explicitly forbade timing changes.
  assert.ok(
    /cron\.schedule\(\s*['"]0\s+\*\s+\*\s+\*\s+\*['"]/.test(SCHEDULER_SRC),
    'showing-reminders cron must remain "0 * * * *"',
  )
})

test('scheduler: daily 10:00 cron schedule "0 10 * * *" preserved (no-contact)', () => {
  assert.ok(
    /cron\.schedule\(\s*['"]0\s+10\s+\*\s+\*\s+\*['"]/.test(SCHEDULER_SRC),
    'no-contact cron must remain "0 10 * * *"',
  )
})

test('scheduler: daily 09:00 cron schedule "0 9 * * *" preserved (property-matching)', () => {
  assert.ok(
    /cron\.schedule\(\s*['"]0\s+9\s+\*\s+\*\s+\*['"]/.test(SCHEDULER_SRC),
    'property-matching cron must remain "0 9 * * *"',
  )
})

test('scheduler: tomorrow-window math (start 0,0,0,0; end 23,59,59,999) preserved', () => {
  assert.ok(
    /start\.setHours\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(SCHEDULER_SRC),
    'start.setHours(0,0,0,0) must remain',
  )
  assert.ok(
    /end\.setHours\(\s*23\s*,\s*59\s*,\s*59\s*,\s*999\s*\)/.test(SCHEDULER_SRC),
    'end.setHours(23,59,59,999) must remain',
  )
})

test('scheduler: showing reminders filter requires reminderSent=false', () => {
  // The idempotency contract: a reminder fires at most once per showing.
  // If this clause drops, every cron tick re-sends every reminder.
  assert.ok(
    /reminderSent\s*:\s*false/.test(SCHEDULER_SRC),
    'showing query must keep reminderSent: false predicate',
  )
})

test('scheduler: showing reminders flip the flag after sending (reminderSent=true)', () => {
  assert.ok(
    /data\s*:\s*\{\s*reminderSent\s*:\s*true\s*\}/.test(SCHEDULER_SRC),
    'post-send update must set reminderSent: true',
  )
})

test('scheduler: showing reminders delegate to telegramService.showingReminderNotification', () => {
  // The reminder transport. If this changes name (e.g. emailService), the
  // notification path silently breaks for current users.
  assert.ok(
    /telegramService\.showingReminderNotification\s*\(/.test(SCHEDULER_SRC),
    'showingReminderNotification call must remain',
  )
})

test('scheduler: no-contact uses 3 * 86_400_000 ms cutoff', () => {
  assert.ok(
    /3\s*\*\s*86_400_000/.test(SCHEDULER_SRC),
    'three-days cutoff literal must remain',
  )
})

test('scheduler: no-contact targets Hot clients only', () => {
  assert.ok(
    /status\s*:\s*['"]Hot['"]/.test(SCHEDULER_SRC),
    'no-contact must filter status === Hot',
  )
})

test('scheduler: no-contact delegates to telegramService.noContactNotification', () => {
  assert.ok(
    /telegramService\.noContactNotification\s*\(/.test(SCHEDULER_SRC),
    'noContactNotification call must remain',
  )
})

test('scheduler: property-matching uses 24h window literal', () => {
  assert.ok(
    /24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/.test(SCHEDULER_SRC),
    'property-matching since-24h literal must remain',
  )
})

test('scheduler: each cron handler wraps work in try/catch (no unhandled rejections)', () => {
  // Three cron callbacks → three try/catch blocks → at least three "logger.error".
  const errorLogs = SCHEDULER_SRC.match(/logger\.error\(/g) || []
  assert.ok(errorLogs.length >= 3, `expected ≥3 logger.error calls, got ${errorLogs.length}`)
})
