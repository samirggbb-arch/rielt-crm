import prisma from '../utils/prisma'
import * as telegramService from './telegram.service'
import { logger } from '../utils/logger'

// TELEGRAM-DRAFT-AUDIT-FOUNDATION-1 — append-only draft lifecycle audit. Recording
// is BEST-EFFORT and NON-CRITICAL: it never throws into the lifecycle and never
// affects exactly-once / the CRM write. Secret-safe: no tokens/headers/full PII.
const BOT_REPORTABLE_EVENTS = new Set(['preview_sent'])

/** Strip token-like substrings + truncate so an audit message can never leak a secret. */
function sanitizeMessage(text: unknown): string {
  return String(text ?? '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .slice(0, 200)
}

async function recordDraftEvent(input: {
  draftId: string
  chatId: string
  eventType: string
  telegramUserId?: string | null
  intent?: string | null
  statusBefore?: string | null
  statusAfter?: string | null
  crmEntityType?: string | null
  crmEntityId?: string | null
  errorCode?: string | null
  errorMessage?: string | null
  meta?: Record<string, unknown> | null
}): Promise<void> {
  try {
    await prisma.telegramDraftEvent.create({
      data: {
        draftId: input.draftId,
        chatId: input.chatId,
        telegramUserId: input.telegramUserId ?? null,
        eventType: input.eventType,
        intent: input.intent ?? null,
        statusBefore: input.statusBefore ?? null,
        statusAfter: input.statusAfter ?? null,
        crmEntityType: input.crmEntityType ?? null,
        crmEntityId: input.crmEntityId ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ? sanitizeMessage(input.errorMessage) : null,
        meta: (input.meta ?? undefined) as object | undefined,
      },
    })
  } catch (err) {
    // Audit is non-critical — a failed event write must NEVER break the draft flow.
    logger.warn('[telegram-draft] audit event write failed', { eventType: input.eventType, draftId: input.draftId })
  }
}

/** List the append-only lifecycle events for a draft (chatId-scoped). For tests/admin. */
export async function listDraftEvents(draftId: string, chatId: string) {
  return prisma.telegramDraftEvent.findMany({
    where: { draftId, chatId },
    orderBy: { createdAt: 'asc' },
  })
}

/** Record a bot-reported lifecycle event (allowlisted; e.g. preview_sent). chatId-scoped. */
export async function recordBotDraftEvent(draftId: string, chatId: string, eventType: string, meta?: Record<string, unknown>) {
  if (!BOT_REPORTABLE_EVENTS.has(eventType)) throw new Error('UNSUPPORTED_EVENT')
  const draft = await prisma.telegramDraft.findFirst({ where: { id: draftId, chatId } }) // chatId-scoped: ignore foreign
  if (!draft) return { ok: false, status: 'unknown' }
  await recordDraftEvent({ draftId, chatId, eventType, intent: draft.intent, meta: meta ?? null })
  return { ok: true }
}

// TELEGRAM-DRAFT-PERSISTENCE-1 — durable Draft Action storage + lifecycle.
// PostgreSQL/Prisma is the source of truth so confirm/cancel survive bot restarts.
// Confirm is EXACTLY-ONCE: an atomic pending→confirmed claim (updateMany guarded by
// status='pending') gates execution, then the intent is dispatched to the EXISTING
// `*FromTelegram` services (no business-logic duplication). chatId-scoped ownership:
// a draft is only resolvable from the chat that created it. NO provider/AI/ledger.
// NO secrets stored or returned (payload is intent fields only; never tokens).

const SUPPORTED_INTENTS = new Set(['create_task', 'parse_lead', 'add_note', 'create_showing', 'update_client', 'test_noop'])

const MSG = {
  notFound: 'Черновик не найден или устарел. Отправьте запрос заново.',
  expired: 'Черновик устарел. Отправьте запрос заново.',
  alreadyConfirmed: 'Это действие уже подтверждено.',
  cancelled: 'Черновик был отменён.',
  failed: 'Не удалось выполнить действие. Попробуйте ещё раз.',
  cancelOk: 'Черновик отменён.',
  cancelTooLate: 'Действие уже выполнено — отмена недоступна.',
}

type DraftRow = {
  id: string
  chatId: string
  intent: string
  payload: unknown
  status: string
  expiresAt: Date
}

/** Execute a confirmed draft by dispatching to the existing Telegram services. */
async function dispatchConfirmedDraft(draft: DraftRow): Promise<{ message: string; resultType: string | null; resultId: string | null }> {
  const chatId = draft.chatId
  const p = (draft.payload || {}) as Record<string, unknown>
  switch (draft.intent) {
    case 'create_task': {
      const task = (await telegramService.createTaskFromTelegram({
        chatId,
        title: String(p.title || ''),
        dueAt: p.dueAt ? String(p.dueAt) : null,
        clientId: p.clientId ? String(p.clientId) : null,
        description: p.description ? String(p.description) : null,
      })) as { id?: string; title?: string }
      return { message: `✅ Задача создана: «${task.title ?? p.title}»`, resultType: 'task', resultId: task.id ?? null }
    }
    case 'parse_lead': {
      const lead = (await telegramService.createLeadFromTelegram({
        chatId,
        fullName: String(p.fullName || ''),
        phone: String(p.phone || ''),
        budget: p.budget == null ? null : Number(p.budget),
        area: p.area ? String(p.area) : null,
        moveInDate: null,
        residents: null,
        pets: null,
        notes: p.notes ? String(p.notes) : null,
      })) as { client?: { id?: string; fullName?: string } }
      return { message: `✅ Лид создан: ${lead.client?.fullName ?? p.fullName}`, resultType: 'client', resultId: lead.client?.id ?? null }
    }
    case 'add_note': {
      const note = (await telegramService.addNoteFromTelegram({
        chatId,
        entityType: (p.entityType === 'deal' ? 'deal' : 'client'),
        entityId: String(p.clientId || p.entityId || ''),
        noteText: String(p.noteText || ''),
      })) as { id?: string; name?: string | null }
      return { message: `✅ Заметка добавлена: ${note.name ?? 'клиент'}`, resultType: 'note', resultId: note.id ?? null }
    }
    case 'create_showing': {
      const deal = (await telegramService.scheduleShowingFromTelegram({
        chatId,
        dealId: String(p.dealId || ''),
        scheduledAt: String(p.scheduledAt || ''),
        notes: p.comment ? String(p.comment) : null,
      })) as { id?: string }
      return { message: '✅ Показ создан', resultType: 'showing', resultId: deal.id ?? null }
    }
    case 'update_client': {
      const updates = (p.updates || {}) as Record<string, unknown>
      const client = (await telegramService.updateClientFromTelegram({
        chatId,
        clientId: String(p.clientId || ''),
        updates: {
          phone: updates.phone ? String(updates.phone) : undefined,
          budget: updates.budget == null ? undefined : Number(updates.budget),
          status: updates.status ? String(updates.status) : undefined,
          noteText: updates.noteText ? String(updates.noteText) : undefined,
        },
      })) as { id?: string; fullName?: string | null }
      return { message: `✅ Клиент обновлён: ${client.fullName ?? 'клиент'}`, resultType: 'client', resultId: client.id ?? null }
    }
    case 'test_noop':
      // Dev-only Draft Action demo (no CRM write) — exercises the durable lifecycle.
      return { message: '✅ Тестовое действие подтверждено (запись в CRM не выполнялась).', resultType: null, resultId: null }
    default:
      throw new Error('UNSUPPORTED_INTENT')
  }
}

/** Safe view (never leaks more than the bot needs; payload included for the owning chat only). */
function safeView(d: { id: string; chatId: string; intent: string; status: string; expiresAt: Date; payload: unknown }) {
  return { draftId: d.id, chatId: d.chatId, intent: d.intent, status: d.status, expiresAt: d.expiresAt.toISOString(), payload: d.payload }
}

/** Persist a pending draft (id provided by the bot). Idempotent on re-create of the same id. */
export async function createBotDraft(input: {
  draftId: string
  chatId: string
  intent: string
  payload: unknown
  expiresAt: string
  telegramUserId?: string | null
  sourceMessageId?: string | null
}) {
  if (!SUPPORTED_INTENTS.has(input.intent)) throw new Error('UNSUPPORTED_INTENT')
  const expiresAt = new Date(input.expiresAt)
  if (Number.isNaN(expiresAt.getTime())) throw new Error('INVALID_EXPIRES_AT')
  const existing = await prisma.telegramDraft.findUnique({ where: { id: input.draftId } })
  if (existing) return { draftId: existing.id, status: existing.status } // idempotent
  const created = await prisma.telegramDraft.create({
    data: {
      id: input.draftId,
      chatId: input.chatId,
      telegramUserId: input.telegramUserId ?? null,
      intent: input.intent,
      payload: input.payload as object,
      status: 'pending',
      expiresAt,
      sourceMessageId: input.sourceMessageId ?? null,
    },
  })
  await recordDraftEvent({
    draftId: created.id,
    chatId: created.chatId,
    telegramUserId: input.telegramUserId ?? null,
    eventType: 'draft_created',
    intent: created.intent,
    statusAfter: 'pending',
    meta: input.sourceMessageId ? { sourceMessageId: String(input.sourceMessageId) } : null,
  })
  return { draftId: created.id, status: created.status }
}

export async function getBotDraft(draftId: string, chatId: string) {
  const d = await prisma.telegramDraft.findFirst({ where: { id: draftId, chatId } }) // chatId-scoped: cross-chat invisible
  return d ? safeView(d) : null
}

/**
 * Confirm a draft EXACTLY ONCE. Atomic pending→confirmed claim gates execution;
 * a second tap / Telegram retry / another chat gets a safe "already/expired" reply
 * and NO second CRM write.
 */
export async function confirmBotDraft(draftId: string, chatId: string) {
  // Look up by id, then verify chat ownership separately so we can audit a
  // cross-chat attempt as ownership_rejected (caller still gets the safe notFound).
  const byId = await prisma.telegramDraft.findUnique({ where: { id: draftId } })
  if (!byId) {
    await recordDraftEvent({ draftId, chatId, eventType: 'not_found', meta: { action: 'confirm' } })
    return { ok: false, status: 'unknown', message: MSG.notFound }
  }
  if (byId.chatId !== chatId) {
    await recordDraftEvent({ draftId, chatId, eventType: 'ownership_rejected', intent: byId.intent, meta: { action: 'confirm', mismatch: true } })
    return { ok: false, status: 'unknown', message: MSG.notFound } // no existence leak
  }
  const existing = byId
  await recordDraftEvent({ draftId, chatId, eventType: 'confirm_requested', intent: existing.intent, statusBefore: existing.status })
  if (existing.status === 'confirmed') {
    await recordDraftEvent({ draftId, chatId, eventType: 'already_processed', intent: existing.intent, statusBefore: 'confirmed' })
    return { ok: false, status: 'confirmed', message: MSG.alreadyConfirmed }
  }
  if (existing.status === 'cancelled') {
    await recordDraftEvent({ draftId, chatId, eventType: 'already_processed', intent: existing.intent, statusBefore: 'cancelled' })
    return { ok: false, status: 'cancelled', message: MSG.cancelled }
  }
  if (existing.status === 'failed') {
    await recordDraftEvent({ draftId, chatId, eventType: 'already_processed', intent: existing.intent, statusBefore: 'failed' })
    return { ok: false, status: 'failed', message: MSG.failed }
  }
  if (existing.status === 'expired' || existing.expiresAt <= new Date()) {
    await prisma.telegramDraft.updateMany({ where: { id: draftId, status: 'pending' }, data: { status: 'expired' } })
    await recordDraftEvent({ draftId, chatId, eventType: 'expired', intent: existing.intent, statusBefore: 'pending', statusAfter: 'expired' })
    return { ok: false, status: 'expired', message: MSG.expired }
  }
  // Atomic claim — only ONE caller transitions pending→confirmed.
  const claim = await prisma.telegramDraft.updateMany({
    where: { id: draftId, chatId, status: 'pending' },
    data: { status: 'confirmed', confirmedAt: new Date() },
  })
  if (claim.count !== 1) {
    // Lost the race (concurrent winner) → NO second CRM write.
    await recordDraftEvent({ draftId, chatId, eventType: 'already_processed', intent: existing.intent, statusBefore: 'pending', meta: { lostRace: true } })
    return { ok: false, status: 'confirmed', message: MSG.alreadyConfirmed }
  }
  // ONLY the claim winner reaches here → exactly-once execution.
  await recordDraftEvent({ draftId, chatId, eventType: 'confirm_claimed', intent: existing.intent, statusBefore: 'pending', statusAfter: 'confirmed' })
  await recordDraftEvent({ draftId, chatId, eventType: 'crm_write_started', intent: existing.intent })
  try {
    const result = await dispatchConfirmedDraft(existing)
    await prisma.telegramDraft.update({ where: { id: draftId }, data: { resultType: result.resultType, resultId: result.resultId } })
    await recordDraftEvent({ draftId, chatId, eventType: 'crm_write_succeeded', intent: existing.intent, statusAfter: 'confirmed', crmEntityType: result.resultType, crmEntityId: result.resultId })
    return { ok: true, status: 'confirmed', message: result.message }
  } catch (err) {
    // Execution failed AFTER the claim — mark failed (no retry-double-write), safe message.
    await prisma.telegramDraft.update({ where: { id: draftId }, data: { status: 'failed', errorCode: 'EXEC_FAILED' } })
    await recordDraftEvent({ draftId, chatId, eventType: 'crm_write_failed', intent: existing.intent, statusBefore: 'confirmed', statusAfter: 'failed', errorCode: 'EXEC_FAILED', errorMessage: err instanceof Error ? err.message : 'execution failed' })
    return { ok: false, status: 'failed', message: MSG.failed }
  }
}

export async function cancelBotDraft(draftId: string, chatId: string) {
  const byId = await prisma.telegramDraft.findUnique({ where: { id: draftId } })
  if (!byId) {
    await recordDraftEvent({ draftId, chatId, eventType: 'not_found', meta: { action: 'cancel' } })
    return { ok: false, status: 'unknown', message: MSG.notFound }
  }
  if (byId.chatId !== chatId) {
    await recordDraftEvent({ draftId, chatId, eventType: 'ownership_rejected', intent: byId.intent, meta: { action: 'cancel', mismatch: true } })
    return { ok: false, status: 'unknown', message: MSG.notFound } // no existence leak
  }
  const existing = byId
  await recordDraftEvent({ draftId, chatId, eventType: 'cancel_requested', intent: existing.intent, statusBefore: existing.status })
  if (existing.status === 'confirmed') {
    await recordDraftEvent({ draftId, chatId, eventType: 'already_processed', intent: existing.intent, statusBefore: 'confirmed' })
    return { ok: false, status: 'confirmed', message: MSG.cancelTooLate }
  }
  if (existing.status === 'cancelled') return { ok: true, status: 'cancelled', message: MSG.cancelOk }
  await prisma.telegramDraft.updateMany({ where: { id: draftId, chatId, status: 'pending' }, data: { status: 'cancelled', cancelledAt: new Date() } })
  await recordDraftEvent({ draftId, chatId, eventType: 'cancelled', intent: existing.intent, statusBefore: 'pending', statusAfter: 'cancelled' })
  return { ok: true, status: 'cancelled', message: MSG.cancelOk }
}
