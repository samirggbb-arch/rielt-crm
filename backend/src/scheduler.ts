import cron from 'node-cron'
import prisma from './utils/prisma'
import * as telegramService from './services/telegram.service'
import { logger } from './utils/logger'

// ─── Showing reminders — every hour ─────────────────────────────────────────
// Finds showings scheduled for tomorrow that haven't received a reminder yet
cron.schedule('0 * * * *', async () => {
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
})

// ─── No-contact reminder for hot clients — daily at 10:00 ───────────────────
// Notifies about Hot clients with no updates for 3+ days
cron.schedule('0 10 * * *', async () => {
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
})

// ─── Property–client matching — daily at 09:00 ──────────────────────────────
// For each property added in the last 24 hours, finds clients whose budget
// falls within ±30% of the property price and notifies the owner.
cron.schedule('0 9 * * *', async () => {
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
})

logger.info('[scheduler] Cron jobs registered: showing reminders (hourly), no-contact (daily 10:00), matching (daily 09:00)')
