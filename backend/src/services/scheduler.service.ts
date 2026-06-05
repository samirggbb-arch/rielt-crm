import prisma from '../utils/prisma'
import * as telegramService from './telegram.service'
import { logger } from '../utils/logger'

// ─────────────────────────────────────────────────────────────────────────────
// Scheduler service (SCHEDULER-UNIT-TESTABILITY-1 / BL-195)
//
// Bodies of the three cron jobs that used to live inline inside
// `scheduler.ts` callbacks. After BL-195 `scheduler.ts` is cron wiring
// only — it registers the three cron expressions and invokes the
// extracted job functions below. Cron schedule literals stay in
// `scheduler.ts` (locked by source-scan tests).
//
// Wire behaviour is byte-for-byte preserved:
//   - same Prisma where clauses;
//   - same include / select projections;
//   - same date-window calculations;
//   - same telegramService.* call shapes;
//   - same `reminderSent` toggle;
//   - same logger.info / logger.error call shapes.
//
// Each job owns its own try/catch so failures cannot bubble up out of
// the cron callback. logger.error is called with the same `[cron] …`
// prefix used pre-BL-195 so log filters do not need updating.
// ─────────────────────────────────────────────────────────────────────────────

// ─── Showing reminders — every hour ────────────────────────────────────────
//
// Finds showings scheduled for tomorrow that haven't received a reminder yet
// and sends a Telegram notification per showing, flipping `reminderSent` to
// true so the next hourly tick does not double-send.
export async function sendShowingRemindersJob(): Promise<void> {
  try {
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    const start = new Date(tomorrow)
    start.setHours(0, 0, 0, 0)
    const end = new Date(tomorrow)
    end.setHours(23, 59, 59, 999)

    const showings = await prisma.dealShowing.findMany({
      where: {
        date: { gte: start, lte: end },
        reminderSent: false,
      },
      include: {
        deal: { include: { property: true } },
      },
    })

    for (const showing of showings) {
      await telegramService.showingReminderNotification(showing.userId, {
        address: showing.deal.property?.address ?? showing.address ?? null,
        date: showing.date,
      })
      await prisma.dealShowing.update({
        where: { id: showing.id },
        data: { reminderSent: true },
      })
    }

    if (showings.length) {
      logger.info(`[cron] Showing reminders sent: ${showings.length}`)
    }
  } catch (err) {
    logger.error('[cron] Showing reminders failed', err)
  }
}

// ─── No-contact reminder for hot clients — daily at 10:00 ──────────────────
//
// Notifies about Hot clients with no updates for 3+ days.
export async function sendNoContactRemindersJob(): Promise<void> {
  try {
    const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000)

    const clients = await prisma.client.findMany({
      where: {
        status: 'Hot',
        updatedAt: { lte: threeDaysAgo },
      },
      include: { user: true },
    })

    for (const client of clients) {
      await telegramService.noContactNotification(client.userId, {
        fullName: client.fullName,
        phone: client.phone,
      })
    }

    if (clients.length) {
      logger.info(`[cron] No-contact reminders sent: ${clients.length}`)
    }
  } catch (err) {
    logger.error('[cron] No-contact reminders failed', err)
  }
}

// ─── Property–client matching — daily at 09:00 ─────────────────────────────
//
// For each property added in the last 24 hours, finds clients whose budget
// falls within ±30% of the property price and notifies the owner.
export async function sendPropertyMatchingJob(): Promise<void> {
  try {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

    const newProperties = await prisma.property.findMany({
      where: { createdAt: { gte: since }, status: 'active' },
    })

    for (const property of newProperties) {
      if (!property.price) continue

      const low = property.price * 0.7
      const high = property.price * 1.3

      const matched = await prisma.client.findMany({
        where: {
          userId: property.userId,
          budget: { gte: low, lte: high },
          status: { in: ['Hot', 'Warm'] },
        },
        select: { fullName: true },
      })

      if (!matched.length) continue

      await telegramService.matchingReadyNotification(
        property.userId,
        { address: property.address },
        matched,
      )
    }

    if (newProperties.length) {
      logger.info(`[cron] Matching run: ${newProperties.length} properties checked`)
    }
  } catch (err) {
    logger.error('[cron] Matching cron failed', err)
  }
}
