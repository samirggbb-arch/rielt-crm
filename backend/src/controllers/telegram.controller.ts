import type { Request, Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as telegramService from '../services/telegram.service'
import * as telegramDraftService from '../services/telegram-draft.service'
import * as telegramInboxEventService from '../services/telegram-inbox-event.service'
import * as telegramOutboxService from '../services/telegram-outbox.service'
import * as telegramRuntimeLeaseService from '../services/telegram-runtime-lease.service'
import { transcribeVoiceForTelegram } from '../services/voiceTranscription.service'
import { getAiProviderConfig } from '../services/aiProviderConfig.service'
import { logger } from '../utils/logger'

// VOICE-AI-USAGE-LEDGER-1 — guards for the bot voice-transcription endpoint.
const VOICE_MAX_DURATION_SEC = Number(process.env.VOICE_MAX_DURATION_SEC ?? '60')
const VOICE_MAX_AUDIO_BYTES = Number(process.env.VOICE_MAX_AUDIO_BYTES ?? String(20 * 1024 * 1024))

type BotRentAction = 'showing_liked' | 'ready_deposit' | 'to_contract' | 'move_in' | 'reject'

const BOT_RENT_ACTIONS: BotRentAction[] = ['showing_liked', 'ready_deposit', 'to_contract', 'move_in', 'reject']

function hasBotAccess(req: Request) {
  const secret = process.env.TELEGRAM_BOT_SECRET
  return Boolean(secret && req.headers['x-telegram-bot-secret'] === secret)
}

function botUnauthorized(res: Response) {
  res.status(401).json({ error: 'Telegram bot is not authorized' })
}

function messageForError(err: unknown) {
  if (!(err instanceof Error)) return 'Telegram integration failed'
  const messages: Record<string, string> = {
    TOKEN_INVALID: 'Код привязки не найден или уже использован',
    TOKEN_EXPIRED: 'Код привязки истек',
    TELEGRAM_NOT_LINKED: 'Telegram не привязан к CRM',
    PHONE_INVALID: 'Телефон должен быть в формате +7 (999) 000-00-00',
  }
  return messages[err.message] || 'Telegram integration failed'
}

export async function status(req: AuthRequest, res: Response) {
  try {
    res.json(await telegramService.getConnectionStatus(req.userId!))
  } catch (err) {
    logger.error('[telegram status] failed to fetch', err)
    res.json({
      connected: false,
      connection: null,
      botUsername: process.env.TELEGRAM_BOT_USERNAME || null,
      botUrl: process.env.TELEGRAM_BOT_USERNAME ? `https://t.me/${process.env.TELEGRAM_BOT_USERNAME}` : null,
      unavailable: true,
    })
  }
}

export async function createToken(req: AuthRequest, res: Response) {
  try {
    res.status(201).json(await telegramService.createLinkToken(req.userId!))
  } catch (err) {
    logger.error('[telegram link-token] create failed', err)
    res.status(500).json({ error: 'Failed to create Telegram link token' })
  }
}

export async function revoke(req: AuthRequest, res: Response) {
  try {
    await telegramService.revokeConnection(req.userId!)
    res.json({ success: true })
  } catch {
    res.status(500).json({ error: 'Failed to revoke Telegram connection' })
  }
}

export async function botStatus(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.getBotStatus(String(chatId)))
  } catch (err) {
    res.status(500).json({ error: 'Status check failed' })
  }
}

export async function botLink(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { token, chatId, username, firstName, lastName } = req.body ?? {}
    if (!token || !chatId) {
      res.status(400).json({ error: 'token and chatId are required' })
      return
    }
    res.json(await telegramService.linkChatByToken(String(token), {
      chatId: String(chatId),
      username: username ? String(username) : null,
      firstName: firstName ? String(firstName) : null,
      lastName: lastName ? String(lastName) : null,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botCreateLead(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, fullName, phone, budget, area, moveInDate, residents, pets, notes } = req.body ?? {}
    if (!chatId || !fullName || !phone) {
      res.status(400).json({ error: 'chatId, fullName and phone are required' })
      return
    }
    const numericBudget = budget === undefined || budget === null || budget === '' ? null : Number(budget)
    if (numericBudget !== null && Number.isNaN(numericBudget)) {
      res.status(400).json({ error: 'budget must be a number' })
      return
    }
    res.status(201).json(await telegramService.createLeadFromTelegram({
      chatId: String(chatId),
      fullName: String(fullName),
      phone: String(phone),
      budget: numericBudget,
      area: area ? String(area) : null,
      moveInDate: moveInDate ? String(moveInDate) : null,
      residents: residents ? String(residents) : null,
      pets: pets ? String(pets) : null,
      notes: notes ? String(notes) : null,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-TEXT-TO-TASK-1 — create a standalone task from the bot AFTER the user
// confirms a Draft Action. Bot-secret guarded; chatId→userId resolved in the
// service. Rules-based: no provider call, no AiUsageLedger row, no token spend.
export async function botCreateTask(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, title, dueAt, clientId, dealId, description } = req.body ?? {}
    if (!chatId || !title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'chatId and title are required' })
      return
    }
    const task = await telegramService.createTaskFromTelegram({
      chatId: String(chatId),
      title: String(title),
      dueAt: dueAt ? String(dueAt) : null,
      clientId: clientId ? String(clientId) : null,
      dealId: dealId ? String(dealId) : null,
      description: description ? String(description) : null,
    })
    res.status(201).json(task)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-ADD-NOTE-1 — append a note to an OWNED client/deal AFTER the user
// confirms a Draft Action. Bot-secret guarded; chatId→userId resolved + ownership
// enforced in the service. Rules-based: no provider call, no ledger, no token spend.
export async function botAddNote(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, entityType, entityId, noteText } = req.body ?? {}
    if (!chatId || !entityType || !entityId || !noteText || typeof noteText !== 'string' || !noteText.trim()) {
      res.status(400).json({ error: 'chatId, entityType, entityId and noteText are required' })
      return
    }
    if (entityType !== 'client' && entityType !== 'deal') {
      res.status(400).json({ error: 'entityType must be client or deal' })
      return
    }
    const note = await telegramService.addNoteFromTelegram({
      chatId: String(chatId),
      entityType,
      entityId: String(entityId),
      noteText: String(noteText),
    })
    res.status(201).json(note)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// AI-DEAL-UPDATE-FLOW-1 — apply a SAFE whitelisted update to an OWNED deal after a
// confirmed draft. Self-auth (hasBotAccess) + inline required-fields; the service
// resolves chatId→userId and enforces ownership (fetchDeal filters by userId). Only
// budget / appended note / rent reject are exposed — rules-based, no provider/ledger.
export async function botUpdateDeal(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, dealId, budget, noteAppend, refuse, reason } = req.body ?? {}
    if (!chatId || !dealId) {
      res.status(400).json({ error: 'chatId and dealId are required' })
      return
    }
    const wantsBudget = typeof budget === 'number' && Number.isFinite(budget) && budget > 0
    const wantsNote = typeof noteAppend === 'string' && noteAppend.trim().length > 0
    const wantsRefuse = refuse === true
    if (!wantsBudget && !wantsNote && !wantsRefuse) {
      res.status(400).json({ error: 'one of budget, noteAppend or refuse is required' })
      return
    }
    const deal = await telegramService.updateDealFromTelegram({
      chatId: String(chatId),
      dealId: String(dealId),
      budget: wantsBudget ? Number(budget) : null,
      noteAppend: wantsNote ? String(noteAppend) : null,
      refuse: wantsRefuse,
      reason: reason != null ? String(reason) : null,
    })
    res.json(deal)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-DRAFT-PERSISTENCE-1 — durable Draft Action endpoints (bot-secret guarded).
// Drafts live in Postgres so confirm/cancel survive bot restarts; confirm is atomic
// exactly-once + executes via the existing services. chatId-scoped ownership; no secrets.
export async function botCreateDraft(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, draftId, intent, payload, expiresAt, telegramUserId, sourceMessageId } = req.body ?? {}
    if (!chatId || !draftId || !intent || !expiresAt || payload == null || typeof payload !== 'object') {
      res.status(400).json({ error: 'chatId, draftId, intent, payload and expiresAt are required' })
      return
    }
    const result = await telegramDraftService.createBotDraft({
      draftId: String(draftId),
      chatId: String(chatId),
      intent: String(intent),
      payload,
      expiresAt: String(expiresAt),
      telegramUserId: telegramUserId ? String(telegramUserId) : null,
      sourceMessageId: sourceMessageId ? String(sourceMessageId) : null,
    })
    res.status(201).json(result)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botGetDraft(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId } = req.query
    const { draftId } = req.params
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const draft = await telegramDraftService.getBotDraft(String(draftId), String(chatId))
    if (!draft) {
      res.status(404).json({ error: 'draft not found' })
      return
    }
    res.json(draft)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botConfirmDraft(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId } = req.body ?? {}
    const { draftId } = req.params
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramDraftService.confirmBotDraft(String(draftId), String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botCancelDraft(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId } = req.body ?? {}
    const { draftId } = req.params
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramDraftService.cancelBotDraft(String(draftId), String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — single-active-runtime lease (bot-secret guarded).
// Acquire before polling / renew while active / release on shutdown. No secrets stored
// or returned (leaseKey = env+botUsername; holderId truncated in denials). No provider/ledger.
export async function botLeaseAcquire(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.leaseKey || !b.environment || !b.holderId) {
      res.status(400).json({ error: 'leaseKey, environment and holderId are required' })
      return
    }
    res.json(await telegramRuntimeLeaseService.acquireLease({
      leaseKey: String(b.leaseKey),
      environment: String(b.environment),
      holderId: String(b.holderId),
      botUsername: b.botUsername ? String(b.botUsername) : null,
      botId: b.botId ? String(b.botId) : null,
      holderHostname: b.holderHostname ? String(b.holderHostname) : null,
      holderPid: b.holderPid != null ? String(b.holderPid) : null,
      holderStartedAt: b.holderStartedAt ? String(b.holderStartedAt) : null,
      ttlSeconds: b.ttlSeconds != null ? Number(b.ttlSeconds) : undefined,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botLeaseRenew(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.leaseKey || !b.holderId) {
      res.status(400).json({ error: 'leaseKey and holderId are required' })
      return
    }
    res.json(await telegramRuntimeLeaseService.renewLease(String(b.leaseKey), String(b.holderId), b.ttlSeconds != null ? Number(b.ttlSeconds) : undefined))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botLeaseRelease(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.leaseKey || !b.holderId) {
      res.status(400).json({ error: 'leaseKey and holderId are required' })
      return
    }
    res.json(await telegramRuntimeLeaseService.releaseLease(String(b.leaseKey), String(b.holderId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-OUTBOX-RETRY-1 — durable outbound state (bot-secret guarded). The bot owns
// the Telegram API + sending/retry; these endpoints persist state. userId resolved
// server-side; body userId ignored; no secrets stored/returned; no provider/ledger.
export async function botCreateOutbox(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.chatId || !b.messageType) {
      res.status(400).json({ error: 'chatId and messageType are required' })
      return
    }
    const result = await telegramOutboxService.createOutboxMessage({
      chatId: String(b.chatId),
      messageType: String(b.messageType),
      textPreview: b.textPreview != null ? String(b.textPreview) : null,
      payload: b.payload && typeof b.payload === 'object' ? b.payload : null,
      telegramUserId: b.telegramUserId ? String(b.telegramUserId) : null,
      relatedDraftId: b.relatedDraftId ? String(b.relatedDraftId) : null,
      relatedInboxEventId: b.relatedInboxEventId ? String(b.relatedInboxEventId) : null,
      handler: b.handler ? String(b.handler) : null,
      routeResult: b.routeResult ? String(b.routeResult) : null,
      idempotencyKey: b.idempotencyKey ? String(b.idempotencyKey) : null,
    })
    res.status(201).json(result)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botOutboxSending(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId } = req.body ?? {}
    if (!chatId) { res.status(400).json({ error: 'chatId is required' }); return }
    res.json(await telegramOutboxService.markSending(String(req.params['id']), String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botOutboxSent(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, telegramMessageId } = req.body ?? {}
    if (!chatId) { res.status(400).json({ error: 'chatId is required' }); return }
    res.json(await telegramOutboxService.markSent(String(req.params['id']), String(chatId), telegramMessageId != null ? String(telegramMessageId) : null))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botOutboxRetry(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, errorCode, errorMessage } = req.body ?? {}
    if (!chatId) { res.status(400).json({ error: 'chatId is required' }); return }
    res.json(await telegramOutboxService.markRetryScheduled(String(req.params['id']), String(chatId), {
      errorCode: errorCode ? String(errorCode) : null,
      errorMessage: errorMessage != null ? String(errorMessage) : null,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botOutboxFailed(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, errorCode, errorMessage } = req.body ?? {}
    if (!chatId) { res.status(400).json({ error: 'chatId is required' }); return }
    res.json(await telegramOutboxService.markFailed(String(req.params['id']), String(chatId), {
      errorCode: errorCode ? String(errorCode) : null,
      errorMessage: errorMessage != null ? String(errorMessage) : null,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botOutboxDue(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const limit = req.query['limit'] ? Number(req.query['limit']) : 20
    res.json({ items: await telegramOutboxService.listDueOutboxMessages(Number.isNaN(limit) ? 20 : limit) })
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-INBOX-EVENT-LOG-1 — record an inbound Telegram activity + routing result.
// Bot-secret guarded; userId resolved from chatId server-side (body userId ignored);
// text/error sanitized in the service. Best-effort, no provider/ledger.
export async function botRecordInboxEvent(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const b = (req.body ?? {}) as Record<string, unknown>
    if (!b.chatId || !b.eventType) {
      res.status(400).json({ error: 'chatId and eventType are required' })
      return
    }
    const result = await telegramInboxEventService.recordTelegramInboxEvent({
      chatId: String(b.chatId),
      telegramUserId: b.telegramUserId ? String(b.telegramUserId) : null,
      telegramMessageId: b.telegramMessageId != null ? String(b.telegramMessageId) : null,
      updateId: b.updateId != null ? String(b.updateId) : null,
      eventType: String(b.eventType),
      textPreview: b.textPreview != null ? String(b.textPreview) : null,
      handler: b.handler ? String(b.handler) : null,
      routeResult: b.routeResult ? String(b.routeResult) : null,
      draftId: b.draftId ? String(b.draftId) : null,
      crmEntityType: b.crmEntityType ? String(b.crmEntityType) : null,
      crmEntityId: b.crmEntityId ? String(b.crmEntityId) : null,
      errorCode: b.errorCode ? String(b.errorCode) : null,
      errorMessage: b.errorMessage != null ? String(b.errorMessage) : null,
      meta: b.meta && typeof b.meta === 'object' ? (b.meta as Record<string, unknown>) : null,
    })
    res.status(201).json(result)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — record a bot-reported lifecycle event
// (allowlisted, e.g. preview_sent after the keyboard is delivered). chatId-scoped.
export async function botRecordDraftEvent(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, eventType, meta } = req.body ?? {}
    const { draftId } = req.params
    if (!chatId || !eventType) {
      res.status(400).json({ error: 'chatId and eventType are required' })
      return
    }
    res.json(await telegramDraftService.recordBotDraftEvent(String(draftId), String(chatId), String(eventType), meta && typeof meta === 'object' ? meta : undefined))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-UPDATE-CLIENT-FROM-TEXT-1 — apply SAFE structured updates to an OWNED
// client AFTER the user confirms a Draft Action. Bot-secret guarded; chatId→userId
// resolved + ownership enforced in the service. Rules-based: no provider, no ledger.
export async function botUpdateClient(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, clientId, updates } = req.body ?? {}
    if (!chatId || !clientId) {
      res.status(400).json({ error: 'chatId and clientId are required' })
      return
    }
    if (!updates || typeof updates !== 'object') {
      res.status(400).json({ error: 'updates object is required' })
      return
    }
    const { phone, budget, status, noteText } = updates as Record<string, unknown>
    const result = await telegramService.updateClientFromTelegram({
      chatId: String(chatId),
      clientId: String(clientId),
      updates: {
        phone: phone ? String(phone) : undefined,
        budget: budget === undefined || budget === null || budget === '' ? undefined : Number(budget),
        status: status ? String(status) : undefined,
        noteText: noteText ? String(noteText) : undefined,
      },
    })
    res.json(result)
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-TEXT-TO-TASK-1 — safe client-name search for confident/ambiguous
// linking. Returns minimal masked fields only. No provider, no ledger.
export async function botSearchClients(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, q } = req.query
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const clients = await telegramService.searchClientsForChat(String(chatId), q ? String(q) : '')
    res.json({ clients })
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-CREATE-SHOWING-1 — safe deal search (by client name) for resolving the
// deal a showing attaches to. Returns minimal {id,label} only. No provider, no ledger.
export async function botSearchDeals(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, q } = req.query
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const deals = await telegramService.searchDealsForChat(String(chatId), q ? String(q) : '')
    res.json({ deals })
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — READ-ONLY compact client matching context (bot-secret
// guarded; chatId→userId scoped in the service). No writes, masked phone only.
export async function botClientContext(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId } = req.query
    const { clientId } = req.params
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const context = await telegramService.getClientContextForChat(String(chatId), String(clientId))
    if (!context) {
      res.status(404).json({ error: 'client not found' })
      return
    }
    res.json({ context })
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// BOT-PROPERTY-MATCHING-DATA-ENDPOINTS-1 — READ-ONLY compact property cards for bot matching
// (bot-secret guarded; chatId→userId scoped in the service). No writes.
export async function botSearchProperties(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, q, limit } = req.query
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const properties = await telegramService.searchPropertiesForChat(
      String(chatId),
      q ? String(q) : '',
      limit ? Number(limit) : 30,
    )
    res.json({ properties })
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botToday(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.getTodayForChat(String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botStats(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.getStatsForChat(String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botRentDeals(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.listActiveRentDealsForChat(String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botScheduleShowing(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, dealId, scheduledAt, notes } = req.body ?? {}
    if (!chatId || !dealId || !scheduledAt) {
      res.status(400).json({ error: 'chatId, dealId and scheduledAt are required' })
      return
    }
    const parsed = new Date(String(scheduledAt))
    if (Number.isNaN(parsed.getTime())) {
      res.status(400).json({ error: 'scheduledAt must be a valid date' })
      return
    }
    res.json(await telegramService.scheduleShowingFromTelegram({
      chatId: String(chatId),
      dealId: String(dealId),
      scheduledAt: parsed.toISOString(),
      notes: notes ? String(notes) : null,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botRentAction(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, dealId, action, reason } = req.body ?? {}
    if (!chatId || !dealId || !action) {
      res.status(400).json({ error: 'chatId, dealId and action are required' })
      return
    }
    if (!BOT_RENT_ACTIONS.includes(String(action) as BotRentAction)) {
      res.status(400).json({ error: 'Unsupported rent action' })
      return
    }
    res.json(await telegramService.performRentActionFromTelegram(String(chatId), String(dealId), String(action) as BotRentAction, reason ? String(reason) : null))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botRentStage(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, dealId, stage } = req.body ?? {}
    if (!chatId || !dealId || stage !== 'call') {
      res.status(400).json({ error: 'chatId, dealId and supported stage are required' })
      return
    }
    res.json(await telegramService.patchRentStageFromTelegram(String(chatId), String(dealId), 'call'))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botParseLead(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, text, source, sourceMeta } = req.body ?? {}
    if (!chatId || !text) {
      res.status(400).json({ error: 'chatId and text are required' })
      return
    }
    // New intake path: source is provided by the bot (handleIntakeLead)
    if (source) {
      res.json(await telegramService.parseIntakeFromTelegram(
        String(chatId),
        String(text),
        source,
        sourceMeta ?? undefined,
      ))
      return
    }
    // Legacy path: AI mode from /lead (no source = skip lead heuristic)
    res.json(await telegramService.parseLeadTextFromTelegram(String(chatId), String(text)))
  } catch (err) {
    res.status(200).json({ aiSkipped: true, error: messageForError(err) })
  }
}

// TELEGRAM-AI-INTENT-CLASSIFY-BACKEND-1 — classify an inbound message the bot's
// deterministic parsers didn't understand. Draft/clarification material only — this
// route NEVER writes to the CRM. Bot-secret guarded like every other /bot route.
export async function botClassifyIntent(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, text } = req.body ?? {}
    if (!chatId || !text) {
      res.status(400).json({ error: 'chatId and text are required' })
      return
    }
    res.json(await telegramService.classifyIntentFromTelegram(String(chatId), String(text)))
  } catch (err) {
    logger.error('[telegram classify-intent] failed', err)
    // Degrade safely: no classification → the bot asks a clarification (never a draft/write).
    res.status(200).json({ aiSkipped: false, aiUsed: false, classification: null })
  }
}

// AI-DRAFT-ENRICHMENT-1 — real AI enrichment for an existing lead DRAFT ("🧠 Улучшить ИИ").
// Bot-secret guarded; chatId resolved server-side; analysis ONLY (no CRM write); 1 Coin via the
// existing lead_parsing operationType ONLY when the provider actually ran (handled in the service).
export async function botEnrichLead(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, draft } = req.body ?? {}
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    const safeDraft = draft && typeof draft === 'object' && !Array.isArray(draft) ? draft : {}
    res.json(await telegramService.enrichLeadFromTelegram(String(chatId), safeDraft))
  } catch (err) {
    logger.error('[telegram enrich-lead] failed', err)
    // Degrade safely: honest failure → the bot shows an "unavailable" message (never a fake card).
    res.status(200).json({ ok: false, aiUsed: false, enrichment: null })
  }
}

// TELEGRAM-AI-ASSISTANT-MVP-1 — real AI assistant answers (daily/risk/reply_coach/client_status).
// Bot-secret guarded; chatId resolved server-side; analysis ONLY (no CRM write); 1 Coin via the
// existing lead_parsing operationType ONLY when the provider actually ran (handled in the service).
export async function botAssistant(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, kind, context } = req.body ?? {}
    if (!chatId || !kind) {
      res.status(400).json({ error: 'chatId and kind are required' })
      return
    }
    const safeContext = context && typeof context === 'object' && !Array.isArray(context) ? context : {}
    res.json(await telegramService.assistantFromTelegram(String(chatId), String(kind), safeContext))
  } catch (err) {
    logger.error('[telegram assistant] failed', err)
    // Degrade safely: honest failure → the bot shows an "unavailable" message (never a fake answer).
    res.status(200).json({ ok: false, aiUsed: false, answer: null })
  }
}

// VOICE-AI-USAGE-LEDGER-1 — transcribe a Telegram voice note (base64 audio in JSON) and record
// usage in ai_usage_ledger. Bot-authed. Returns recognized text PREVIEW only — never creates a
// CRM record/draft. Never logs the raw audio, the transcript, or the provider key.
export async function botTranscribeVoice(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, audioBase64, mimeType, durationSec, telegramMessageId } = req.body ?? {}
    if (!chatId || !audioBase64) {
      res.status(400).json({ error: 'chatId and audioBase64 are required' })
      return
    }
    // ADMIN-AI-PROVIDER-CONTROL-1 — limits come from admin config (env fallback).
    const cfg = await getAiProviderConfig('voice_transcription')
    const maxDur = cfg.maxDurationSec ?? VOICE_MAX_DURATION_SEC
    const maxBytes = cfg.maxBytes ?? VOICE_MAX_AUDIO_BYTES
    const dur = Number(durationSec) || 0
    if (dur > maxDur) {
      res.status(200).json({ ok: false, reason: 'too_long' })
      return
    }
    let audioBuffer: Buffer
    try {
      audioBuffer = Buffer.from(String(audioBase64), 'base64')
    } catch {
      res.status(400).json({ error: 'invalid audioBase64' })
      return
    }
    if (!audioBuffer.length) {
      res.status(200).json({ ok: false, reason: 'empty_audio' })
      return
    }
    if (audioBuffer.length > maxBytes) {
      res.status(200).json({ ok: false, reason: 'too_large' })
      return
    }
    const result = await transcribeVoiceForTelegram({
      chatId: String(chatId),
      audioBuffer,
      mimeType: mimeType ? String(mimeType) : undefined,
      durationSec: dur,
      telegramMessageId,
    })
    // Never surface provider internals/secrets to the bot/user; only the safe result.
    res.status(200).json(result)
  } catch (err) {
    logger.error('[telegram transcribe-voice] failed', err)
    res.status(200).json({ ok: false, reason: 'transcription_error' })
  }
}

export async function botCreateParsedLead(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, rawText, parsed } = req.body ?? {}
    if (!chatId || !rawText || !parsed) {
      res.status(400).json({ error: 'chatId, rawText and parsed are required' })
      return
    }
    res.status(201).json(await telegramService.createParsedLeadFromTelegram({
      chatId: String(chatId),
      rawText: String(rawText),
      parsed,
    }))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

// TELEGRAM-PROPERTY-CATEGORY-UX-AND-AI-PARSE-1 — AI parse of an unclear/typo property-add message
// into a DRAFT. Bot-secret guarded; userId resolved server-side from chatId; analysis ONLY (NEVER
// writes to CRM); 1 Coin via the existing lead_parsing operationType ONLY on a useful AI parse.
export async function botParseProperty(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, rawText } = req.body ?? {}
    if (!chatId || !rawText) {
      res.status(400).json({ error: 'chatId and rawText are required' })
      return
    }
    res.json(await telegramService.parsePropertyFromTelegram(String(chatId), String(rawText)))
  } catch (err) {
    logger.error('[telegram parse-property] failed', err)
    // Degrade safely: honest failure → the bot shows an "unavailable" message (never a fake 🧠 draft).
    res.status(200).json({ ok: false, code: 'server_error', aiUsed: false, draft: null })
  }
}

// TELEGRAM-PROPERTY-CREATE-CONFIRM-1 — create a text-only property from a CONFIRMED Telegram draft.
// Bot-secret guarded; userId is resolved server-side from chatId (NEVER trusted from the body); the
// write is scoped to that user. Known outcomes (not_linked / validation_failed / success) return 200
// with an `ok` flag so the bot keeps the draft on failure and never fakes success; only an unexpected
// error → 500. The bot must send `draft` (parsed fields) — userId in the body is ignored.
export async function botCreateParsedProperty(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const { chatId, draft } = req.body ?? {}
    if (!chatId || !draft || typeof draft !== 'object' || Array.isArray(draft)) {
      res.status(400).json({ error: 'chatId and draft are required' })
      return
    }
    res.json(await telegramService.createPropertyFromTelegram(String(chatId), draft))
  } catch (err) {
    logger.error('[telegram parsed-properties] failed', err)
    // Degrade safely: honest server error → the bot keeps the draft and shows a temporary error.
    res.status(500).json({ ok: false, code: 'server_error' })
  }
}

export async function botPendingReminders(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    res.json(await telegramService.listPendingShowingReminders())
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botPendingPostShowing(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    res.json(await telegramService.listPendingPostShowingPrompts())
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

export async function botPendingFollowUps(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    res.json(await telegramService.listPendingFollowUps())
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}

function telegramWebhookAuthorized(req: Request): boolean {
  const secret = process.env.TELEGRAM_BOT_SECRET?.trim()
  if (!secret) return false
  return req.headers['x-telegram-bot-api-secret-token'] === secret
}

export async function botWebhook(req: Request, res: Response) {
  if (!telegramWebhookAuthorized(req)) {
    logger.warn('[TG WEBHOOK] unauthorized request')
    res.status(401).json({ error: 'Unauthorized' })
    return
  }

  res.sendStatus(200)

  try {
    await telegramService.handleBotWebhook(req.body ?? {})
  } catch (err) {
    logger.error('[TG WEBHOOK] handler error', { error: err instanceof Error ? err.message : err })
  }
}

export async function botWebhookTest(req: Request, res: Response) {
  if (!telegramWebhookAuthorized(req)) {
    res.status(401).json({ error: 'Unauthorized' })
    return
  }
  res.json({ ok: true })
}

export async function botGetAiBalance(req: Request, res: Response) {
  if (!hasBotAccess(req)) return botUnauthorized(res)
  try {
    const chatId = req.query['chatId']
    if (!chatId) {
      res.status(400).json({ error: 'chatId is required' })
      return
    }
    res.json(await telegramService.getAiBalanceForChat(String(chatId)))
  } catch (err) {
    res.status(400).json({ error: messageForError(err) })
  }
}
