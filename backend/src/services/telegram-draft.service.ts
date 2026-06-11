import prisma from '../utils/prisma'
import * as telegramService from './telegram.service'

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
  const existing = await prisma.telegramDraft.findFirst({ where: { id: draftId, chatId } })
  if (!existing) return { ok: false, status: 'unknown', message: MSG.notFound }
  if (existing.status === 'confirmed') return { ok: false, status: 'confirmed', message: MSG.alreadyConfirmed }
  if (existing.status === 'cancelled') return { ok: false, status: 'cancelled', message: MSG.cancelled }
  if (existing.status === 'failed') return { ok: false, status: 'failed', message: MSG.failed }
  if (existing.status === 'expired' || existing.expiresAt <= new Date()) {
    await prisma.telegramDraft.updateMany({ where: { id: draftId, status: 'pending' }, data: { status: 'expired' } })
    return { ok: false, status: 'expired', message: MSG.expired }
  }
  // Atomic claim — only ONE caller transitions pending→confirmed.
  const claim = await prisma.telegramDraft.updateMany({
    where: { id: draftId, chatId, status: 'pending' },
    data: { status: 'confirmed', confirmedAt: new Date() },
  })
  if (claim.count !== 1) return { ok: false, status: 'confirmed', message: MSG.alreadyConfirmed } // lost the race → no double write
  try {
    const result = await dispatchConfirmedDraft(existing)
    await prisma.telegramDraft.update({ where: { id: draftId }, data: { resultType: result.resultType, resultId: result.resultId } })
    return { ok: true, status: 'confirmed', message: result.message }
  } catch {
    // Execution failed AFTER the claim — mark failed (no retry-double-write), safe message.
    await prisma.telegramDraft.update({ where: { id: draftId }, data: { status: 'failed', errorCode: 'EXEC_FAILED' } })
    return { ok: false, status: 'failed', message: MSG.failed }
  }
}

export async function cancelBotDraft(draftId: string, chatId: string) {
  const existing = await prisma.telegramDraft.findFirst({ where: { id: draftId, chatId } })
  if (!existing) return { ok: false, status: 'unknown', message: MSG.notFound }
  if (existing.status === 'confirmed') return { ok: false, status: 'confirmed', message: MSG.cancelTooLate }
  if (existing.status === 'cancelled') return { ok: true, status: 'cancelled', message: MSG.cancelOk }
  await prisma.telegramDraft.updateMany({ where: { id: draftId, chatId, status: 'pending' }, data: { status: 'cancelled', cancelledAt: new Date() } })
  return { ok: true, status: 'cancelled', message: MSG.cancelOk }
}
