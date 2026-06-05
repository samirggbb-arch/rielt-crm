import cron from 'node-cron'
import {
  sendShowingRemindersJob,
  sendNoContactRemindersJob,
  sendPropertyMatchingJob,
} from './services/scheduler.service'
import { logger } from './utils/logger'

// ─────────────────────────────────────────────────────────────────────────────
// Cron wiring only (SCHEDULER-UNIT-TESTABILITY-1 / BL-195).
//
// Job bodies live in `services/scheduler.service.ts` so they can be unit-
// tested and reused. This file now only:
//   - registers the cron expressions;
//   - delegates each tick to the matching extracted job function;
//   - logs the boot-time registration line.
//
// Cron schedule literals MUST remain exactly:
//   '0 * * * *'   showing reminders (hourly)
//   '0 10 * * *'  no-contact reminders (daily 10:00)
//   '0 9 * * *'   property–client matching (daily 09:00)
//
// They are pinned by source-scan tests in
// `backend/test/scheduler.behavior.test.ts`.
// ─────────────────────────────────────────────────────────────────────────────

// ─── Showing reminders — every hour ─────────────────────────────────────────
cron.schedule('0 * * * *', sendShowingRemindersJob)

// ─── No-contact reminder for hot clients — daily at 10:00 ───────────────────
cron.schedule('0 10 * * *', sendNoContactRemindersJob)

// ─── Property–client matching — daily at 09:00 ──────────────────────────────
cron.schedule('0 9 * * *', sendPropertyMatchingJob)

logger.info('[scheduler] Cron jobs registered: showing reminders (hourly), no-contact (daily 10:00), matching (daily 09:00)')
