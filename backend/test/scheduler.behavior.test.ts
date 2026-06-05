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
// SCHEDULER-UNIT-TESTABILITY-1 / BL-195 extracted the three cron handler
// bodies into named exports inside `services/scheduler.service.ts`.
// `scheduler.ts` is now cron wiring only — it registers the three cron
// expressions (the literals stay there, pinned below) and delegates each
// tick to the matching extracted function.
//
// - Cron schedule literal pins → still scan `SCHEDULER_SRC`.
// - Body invariants (window math, prisma where clauses, telegram
//   delegation, reminderSent toggle, 3-day / 24h cutoffs, try/catch +
//   logger.error) → now scan `SCHEDULER_SERVICE_SRC`.
//
// Source: backend/src/scheduler.ts + backend/src/services/scheduler.service.ts
// ─────────────────────────────────────────────────────────────────────────────

const SCHEDULER_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'scheduler.ts'),
  'utf8',
)

const SCHEDULER_SERVICE_SRC = fs.readFileSync(
  path.join(__dirname, '..', 'src', 'services', 'scheduler.service.ts'),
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

test('scheduler.service: tomorrow-window math (start 0,0,0,0; end 23,59,59,999) preserved', () => {
  // Body moved to scheduler.service.ts in BL-195; the literal must
  // remain there byte-for-byte so the hourly job still selects the
  // tomorrow-day window.
  assert.ok(
    /start\.setHours\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(SCHEDULER_SERVICE_SRC),
    'start.setHours(0,0,0,0) must remain in scheduler.service',
  )
  assert.ok(
    /end\.setHours\(\s*23\s*,\s*59\s*,\s*59\s*,\s*999\s*\)/.test(SCHEDULER_SERVICE_SRC),
    'end.setHours(23,59,59,999) must remain in scheduler.service',
  )
})

test('scheduler.service: showing reminders filter requires reminderSent=false', () => {
  // The idempotency contract: a reminder fires at most once per showing.
  // If this clause drops, every cron tick re-sends every reminder.
  assert.ok(
    /reminderSent\s*:\s*false/.test(SCHEDULER_SERVICE_SRC),
    'showing query must keep reminderSent: false predicate',
  )
})

test('scheduler.service: showing reminders flip the flag after sending (reminderSent=true)', () => {
  assert.ok(
    /data\s*:\s*\{\s*reminderSent\s*:\s*true\s*\}/.test(SCHEDULER_SERVICE_SRC),
    'post-send update must set reminderSent: true',
  )
})

test('scheduler.service: showing reminders delegate to telegramService.showingReminderNotification', () => {
  // The reminder transport. If this changes name (e.g. emailService), the
  // notification path silently breaks for current users.
  assert.ok(
    /telegramService\.showingReminderNotification\s*\(/.test(SCHEDULER_SERVICE_SRC),
    'showingReminderNotification call must remain',
  )
})

test('scheduler.service: no-contact uses 3 * 86_400_000 ms cutoff', () => {
  assert.ok(
    /3\s*\*\s*86_400_000/.test(SCHEDULER_SERVICE_SRC),
    'three-days cutoff literal must remain',
  )
})

test('scheduler.service: no-contact targets Hot clients only', () => {
  assert.ok(
    /status\s*:\s*['"]Hot['"]/.test(SCHEDULER_SERVICE_SRC),
    'no-contact must filter status === Hot',
  )
})

test('scheduler.service: no-contact delegates to telegramService.noContactNotification', () => {
  assert.ok(
    /telegramService\.noContactNotification\s*\(/.test(SCHEDULER_SERVICE_SRC),
    'noContactNotification call must remain',
  )
})

test('scheduler.service: property-matching uses 24h window literal', () => {
  assert.ok(
    /24\s*\*\s*60\s*\*\s*60\s*\*\s*1000/.test(SCHEDULER_SERVICE_SRC),
    'property-matching since-24h literal must remain',
  )
})

test('scheduler.service: each extracted job wraps work in try/catch (no unhandled rejections)', () => {
  // Three extracted jobs → three try/catch blocks → at least three
  // logger.error calls. Pinning ≥3 keeps the door open for adding a
  // fourth job; pinning the per-job error prefix below keeps drift
  // visible.
  const errorLogs = SCHEDULER_SERVICE_SRC.match(/logger\.error\(/g) || []
  assert.ok(errorLogs.length >= 3, `expected ≥3 logger.error calls in scheduler.service, got ${errorLogs.length}`)
  for (const prefix of [
    "'\\[cron\\] Showing reminders failed'",
    "'\\[cron\\] No-contact reminders failed'",
    "'\\[cron\\] Matching cron failed'",
  ]) {
    assert.ok(
      new RegExp(`logger\\.error\\(\\s*${prefix}`).test(SCHEDULER_SERVICE_SRC),
      `logger.error prefix ${prefix} must remain in scheduler.service (log filters depend on it)`,
    )
  }
})

// ── BL-195 source-scan: scheduler.ts is wiring only ──────────────────────

test('BL-195: scheduler.ts no longer imports prisma directly', () => {
  assert.ok(
    !/from\s+['"]\.\/utils\/prisma['"]/.test(SCHEDULER_SRC),
    'scheduler.ts must delegate to scheduler.service — no direct prisma import',
  )
})

test('BL-195: scheduler.ts no longer calls prisma.* directly', () => {
  assert.ok(
    !/\bprisma\.\w+\(/.test(SCHEDULER_SRC),
    'scheduler.ts must not call prisma.* directly (moved to scheduler.service)',
  )
})

test('BL-195: scheduler.ts no longer imports telegram.service directly', () => {
  // The telegram transport is reached from inside the extracted job
  // bodies in scheduler.service.ts. scheduler.ts itself only wires
  // crons; importing telegramService here would be dead code.
  assert.ok(
    !/from\s+['"]\.\/services\/telegram\.service['"]/.test(SCHEDULER_SRC),
    'scheduler.ts must not import telegram.service directly (moved to scheduler.service)',
  )
})

test('BL-195: scheduler.ts imports the three extracted jobs from ./services/scheduler.service', () => {
  for (const name of ['sendShowingRemindersJob', 'sendNoContactRemindersJob', 'sendPropertyMatchingJob']) {
    assert.ok(
      new RegExp(`import\\s*\\{[\\s\\S]*?${name}[\\s\\S]*?\\}\\s*from\\s*['"]\\.\\/services\\/scheduler\\.service['"]`).test(SCHEDULER_SRC),
      `scheduler.ts must import ${name} from ./services/scheduler.service`,
    )
  }
})

test('BL-195: scheduler.ts still imports cron and registers exactly three cron.schedule jobs', () => {
  assert.ok(
    /import\s+cron\s+from\s+['"]node-cron['"]/.test(SCHEDULER_SRC),
    'cron import must remain',
  )
  const schedules = SCHEDULER_SRC.match(/cron\.schedule\(/g) ?? []
  assert.equal(
    schedules.length,
    3,
    `scheduler.ts must register exactly 3 cron jobs; found ${schedules.length}`,
  )
})

test('BL-195: each cron.schedule delegates to the matching extracted job by name (no inline arrow body)', () => {
  // Pin that each call form is `cron.schedule('<literal>', <jobName>)` —
  // no inline `async () => { … }` callback would mean the body crept
  // back into scheduler.ts.
  for (const [literal, jobName] of [
    ["0 \\* \\* \\* \\*", 'sendShowingRemindersJob'],
    ['0 10 \\* \\* \\*', 'sendNoContactRemindersJob'],
    ['0 9 \\* \\* \\*', 'sendPropertyMatchingJob'],
  ] as const) {
    const re = new RegExp(`cron\\.schedule\\(\\s*['"]${literal}['"]\\s*,\\s*${jobName}\\s*\\)`)
    assert.ok(
      re.test(SCHEDULER_SRC),
      `expected cron.schedule('${literal.replace(/\\/g, '')}', ${jobName}) — no inline body`,
    )
  }
})

test('BL-195: scheduler.service.ts exports the three named async job functions', () => {
  for (const name of ['sendShowingRemindersJob', 'sendNoContactRemindersJob', 'sendPropertyMatchingJob']) {
    assert.ok(
      new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(\\s*\\)\\s*:\\s*Promise<void>`).test(SCHEDULER_SERVICE_SRC),
      `scheduler.service.ts must export \`async function ${name}(): Promise<void>\``,
    )
  }
})

test('BL-195: scheduler.service.ts owns Prisma access for the three jobs', () => {
  assert.ok(
    /import\s+prisma\s+from\s+['"]\.\.\/utils\/prisma['"]/.test(SCHEDULER_SERVICE_SRC),
    'scheduler.service must import the prisma client',
  )
  // Pin each job's primary Prisma read.
  assert.ok(
    /prisma\.dealShowing\.findMany/.test(SCHEDULER_SERVICE_SRC),
    'showing reminders job must read deal_showings',
  )
  assert.ok(
    /prisma\.dealShowing\.update/.test(SCHEDULER_SERVICE_SRC),
    'showing reminders job must flip reminderSent via dealShowing.update',
  )
  assert.ok(
    /prisma\.client\.findMany/.test(SCHEDULER_SERVICE_SRC),
    'no-contact + property-matching jobs must read clients via prisma.client.findMany',
  )
  assert.ok(
    /prisma\.property\.findMany/.test(SCHEDULER_SERVICE_SRC),
    'property-matching job must read properties via prisma.property.findMany',
  )
})

test('BL-195: no Redis / Arq / queue / worker dependency introduced (per BL-198 deferred)', () => {
  // The AI-RUNTIME-QUEUE-READINESS-PLAN-1 (BL-198) is intentionally
  // queued and must not be silently kick-started here.
  for (const src of [SCHEDULER_SRC, SCHEDULER_SERVICE_SRC]) {
    assert.ok(
      !/from\s+['"](?:bullmq|ioredis|redis|@redis\/|arq|kue|bee-queue|bull)['"]/.test(src),
      'scheduler files must not import any queue / Redis client (BL-198 is the dedicated planning block)',
    )
  }
})

test('BL-195: property-matching ±30% budget bounds preserved (low = price * 0.7; high = price * 1.3)', () => {
  // Bound math is the business rule of the matching cron. Pin both
  // literals so a future agent can't silently widen or tighten the
  // window without surfacing in tests.
  assert.ok(
    /property\.price\s*\*\s*0\.7/.test(SCHEDULER_SERVICE_SRC),
    'low bound `price * 0.7` must remain',
  )
  assert.ok(
    /property\.price\s*\*\s*1\.3/.test(SCHEDULER_SERVICE_SRC),
    'high bound `price * 1.3` must remain',
  )
})

test('BL-195: property-matching client filter requires status in ["Hot","Warm"]', () => {
  assert.ok(
    /status\s*:\s*\{\s*in\s*:\s*\[\s*['"]Hot['"]\s*,\s*['"]Warm['"]\s*\]\s*\}/.test(SCHEDULER_SERVICE_SRC),
    'property-matching client filter must remain status: { in: ["Hot","Warm"] }',
  )
})

test('BL-195: property-matching delegates to telegramService.matchingReadyNotification with (userId, { address }, matched)', () => {
  assert.ok(
    /telegramService\.matchingReadyNotification\(\s*property\.userId\s*,\s*\{\s*address\s*:\s*property\.address\s*\}\s*,\s*matched\s*,?\s*\)/.test(SCHEDULER_SERVICE_SRC),
    'matchingReadyNotification call shape must remain matchingReadyNotification(property.userId, { address: property.address }, matched)',
  )
})

test('BL-195: showing reminders address fallback chain (deal.property?.address ?? showing.address ?? null) preserved', () => {
  assert.ok(
    /address\s*:\s*showing\.deal\.property\?\.address\s*\?\?\s*showing\.address\s*\?\?\s*null/.test(SCHEDULER_SERVICE_SRC),
    'showing reminders address fallback `deal.property?.address ?? showing.address ?? null` must remain',
  )
})

test('BL-195: no-contact delegates to telegramService.noContactNotification with (userId, { fullName, phone })', () => {
  // Source is multi-line; trailing commas after each object property are
  // allowed. Use a tolerant regex that matches the key/value pairs in
  // order regardless of whitespace / trailing-comma styling.
  assert.ok(
    /telegramService\.noContactNotification\(\s*client\.userId\s*,\s*\{\s*fullName\s*:\s*client\.fullName\s*,\s*phone\s*:\s*client\.phone\s*,?\s*\}\s*,?\s*\)/.test(SCHEDULER_SERVICE_SRC),
    'noContactNotification call shape must remain (client.userId, { fullName, phone })',
  )
})
