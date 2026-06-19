import { Router } from 'express'
import { authMiddleware } from '../middleware/auth.middleware'
import * as telegramController from '../controllers/telegram.controller'

const router = Router()

router.get('/connection', authMiddleware, telegramController.status)
router.post('/link-token', authMiddleware, telegramController.createToken)
router.delete('/connection', authMiddleware, telegramController.revoke)

router.get('/bot/status', telegramController.botStatus)
router.post('/bot/link', telegramController.botLink)
router.post('/bot/leads', telegramController.botCreateLead)
router.get('/bot/today', telegramController.botToday)
router.get('/bot/stats', telegramController.botStats)
router.get('/bot/rent-deals', telegramController.botRentDeals)
router.post('/bot/showings', telegramController.botScheduleShowing)
// TELEGRAM-TEXT-TO-TASK-1 — standalone task creation (post-confirmation) + safe
// client search for linking. Bot-secret guarded; chatId→userId in the service.
router.post('/bot/tasks', telegramController.botCreateTask)
router.get('/bot/clients/search', telegramController.botSearchClients)
// BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — READ-ONLY bot-scoped matching data (bot-secret guarded;
// chatId→userId scoped). No writes, no schema change.
router.get('/bot/clients/:clientId/context', telegramController.botClientContext)
router.get('/bot/properties/search', telegramController.botSearchProperties)
// TELEGRAM-ADD-NOTE-1 — append a note to an owned client/deal (post-confirmation).
router.post('/bot/notes', telegramController.botAddNote)
// TELEGRAM-CREATE-SHOWING-1 — safe deal search (by client) to resolve a showing's deal.
router.get('/bot/deals/search', telegramController.botSearchDeals)
// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — safe structured client updates (post-confirmation).
router.post('/bot/clients/update', telegramController.botUpdateClient)
// AI-DEAL-UPDATE-FLOW-1 — safe whitelisted deal updates (budget/note/reject; post-confirmation).
router.post('/bot/deals/update', telegramController.botUpdateDeal)
// TELEGRAM-DRAFT-PERSISTENCE-1 — durable Draft Action lifecycle (survives bot restarts).
router.post('/bot/drafts', telegramController.botCreateDraft)
router.get('/bot/drafts/:draftId', telegramController.botGetDraft)
router.post('/bot/drafts/:draftId/confirm', telegramController.botConfirmDraft)
router.post('/bot/drafts/:draftId/cancel', telegramController.botCancelDraft)
// TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — bot-reported lifecycle events (allowlisted, e.g. preview_sent).
router.post('/bot/drafts/:draftId/events', telegramController.botRecordDraftEvent)
// TELEGRAM-INBOX-EVENT-LOG-1 — durable log of inbound activity + routing result.
router.post('/bot/inbox-events', telegramController.botRecordInboxEvent)
// TELEGRAM-RUNTIME-LEASE-LOCK-1 — single-active-runtime lease (acquire before polling).
router.post('/bot/runtime-lease/acquire', telegramController.botLeaseAcquire)
router.post('/bot/runtime-lease/renew', telegramController.botLeaseRenew)
router.post('/bot/runtime-lease/release', telegramController.botLeaseRelease)
// TELEGRAM-OUTBOX-RETRY-1 — durable outbound state + bounded retry (bot-managed sending).
router.get('/bot/outbox/due', telegramController.botOutboxDue)
router.post('/bot/outbox', telegramController.botCreateOutbox)
router.post('/bot/outbox/:id/sending', telegramController.botOutboxSending)
router.post('/bot/outbox/:id/sent', telegramController.botOutboxSent)
router.post('/bot/outbox/:id/retry', telegramController.botOutboxRetry)
router.post('/bot/outbox/:id/failed', telegramController.botOutboxFailed)
router.post('/bot/rent-action', telegramController.botRentAction)
router.post('/bot/rent-stage', telegramController.botRentStage)
router.post('/bot/parse-lead', telegramController.botParseLead)
router.post('/bot/classify-intent', telegramController.botClassifyIntent)
// AI-DRAFT-ENRICHMENT-1 — real AI enrichment of an existing lead draft ("🧠 Улучшить ИИ"). Analysis
// only (no CRM write); charges via the existing lead_parsing operationType. No schema change.
router.post('/bot/enrich-lead', telegramController.botEnrichLead)
// TELEGRAM-AI-ASSISTANT-MVP-1 — real AI assistant answers (daily/risk/reply_coach/client_status).
// Analysis only (no CRM write); charges via the existing lead_parsing operationType. No schema change.
router.post('/bot/assistant', telegramController.botAssistant)
// VOICE-AI-USAGE-LEDGER-1 — voice-note transcription (preview only, records usage; no CRM write).
router.post('/bot/transcribe-voice', telegramController.botTranscribeVoice)
router.post('/bot/parsed-leads', telegramController.botCreateParsedLead)
// TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — confirmed text-only property create from a Telegram draft.
router.post('/bot/parsed-properties', telegramController.botCreateParsedProperty)
// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — AI parse of an unclear/typo property message (analysis only).
router.post('/bot/parse-property', telegramController.botParseProperty)
router.get('/bot/pending-reminders', telegramController.botPendingReminders)
router.get('/bot/pending-post-showing', telegramController.botPendingPostShowing)
router.get('/bot/pending-follow-ups', telegramController.botPendingFollowUps)
router.get('/bot/ai-balance', telegramController.botGetAiBalance)

router.post('/webhook', telegramController.botWebhook)

if (process.env.NODE_ENV !== 'production') {
  router.post('/webhook/test', telegramController.botWebhookTest)
}

export default router
