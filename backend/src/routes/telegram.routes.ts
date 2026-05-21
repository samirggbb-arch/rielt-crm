import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as telegramController from '../controllers/telegram.controller'

const router = Router()

router.get('/connection', authMiddleware, telegramController.status)
router.post('/link-token', authMiddleware, telegramController.createToken)
router.delete('/connection', authMiddleware, telegramController.revoke)

router.post('/bot/link', telegramController.botLink)
router.post('/bot/leads', telegramController.botCreateLead)
router.get('/bot/today', telegramController.botToday)
router.get('/bot/rent-deals', telegramController.botRentDeals)
router.post('/bot/showings', telegramController.botScheduleShowing)
router.post('/bot/rent-action', telegramController.botRentAction)
router.post('/bot/rent-stage', telegramController.botRentStage)
router.post('/bot/parse-lead', telegramController.botParseLead)
router.post('/bot/parsed-leads', telegramController.botCreateParsedLead)
router.get('/bot/pending-reminders', telegramController.botPendingReminders)
router.get('/bot/pending-post-showing', telegramController.botPendingPostShowing)
router.get('/bot/pending-follow-ups', telegramController.botPendingFollowUps)

router.post('/webhook', (req, res, next) => {
  console.log('[TG ROUTE HIT]', {
    secret: req.headers['x-telegram-bot-api-secret-token'],
    contentType: req.headers['content-type'],
    bodyKeys: req.body ? Object.keys(req.body) : null,
    body: JSON.stringify(req.body ?? {}).slice(0, 120),
  })
  next()
}, telegramController.botWebhook)

router.post('/webhook/test', telegramController.botWebhookTest)

export default router
