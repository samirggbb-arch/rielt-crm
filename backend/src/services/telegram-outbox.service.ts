import prisma from '../utils/prisma'

// TELEGRAM-OUTBOX-RETRY-1 — durable state for outbound Telegram sends (Option A:
// the BOT owns the Telegram API + sending/retry; this backend is the durable store).
// chatId-scoped; userId resolved server-side (never trusted from the bot body).
// Secret-safe: textPreview truncated/redacted here too; errorMessage sanitized;
// payload is the bot's own resend body (no tokens/headers). NO provider/AI/ledger.

const PREVIEW_MAX = 400
const ERROR_MAX = 200
// Bounded backoff for transient failures (ms): 30s, 2m, 5m, 15m, then 30m cap.
const BACKOFF_MS = [30_000, 120_000, 300_000, 900_000, 1_800_000]

function redact(text: unknown, max: number): string {
  return String(text ?? '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .slice(0, max)
}

function sanitizeTextPreview(text: unknown): string | null {
  const t = redact(text, PREVIEW_MAX).trim()
  return t.length ? t : null
}

async function resolveUserIdByChatId(chatId: string): Promise<string | null> {
  try {
    const s = await prisma.userSettings.findFirst({ where: { telegramChatId: chatId } })
    return s?.userId ?? null
  } catch {
    return null
  }
}

function backoffFor(attempt: number): number {
  return BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]
}

/** Safe view for the bot (incl. payload so it can resend; payload has no secrets). */
function ownerView(d: {
  id: string; chatId: string; messageType: string; payload: unknown; status: string; attempts: number; maxAttempts: number
}) {
  return { id: d.id, chatId: d.chatId, messageType: d.messageType, payload: d.payload, status: d.status, attempts: d.attempts, maxAttempts: d.maxAttempts }
}

export async function createOutboxMessage(input: {
  chatId: string
  messageType: string
  textPreview?: string | null
  payload?: unknown
  telegramUserId?: string | null
  relatedDraftId?: string | null
  relatedInboxEventId?: string | null
  handler?: string | null
  routeResult?: string | null
  maxAttempts?: number
  idempotencyKey?: string | null
}) {
  // Idempotent create: if the key already exists, return the existing record.
  if (input.idempotencyKey) {
    const existing = await prisma.telegramOutboxMessage.findUnique({ where: { idempotencyKey: input.idempotencyKey } })
    if (existing) return ownerView(existing)
  }
  const userId = await resolveUserIdByChatId(input.chatId)
  const created = await prisma.telegramOutboxMessage.create({
    data: {
      chatId: input.chatId,
      telegramUserId: input.telegramUserId ?? null,
      userId,
      messageType: input.messageType,
      textPreview: sanitizeTextPreview(input.textPreview),
      payload: (input.payload ?? undefined) as object | undefined,
      status: 'pending',
      maxAttempts: typeof input.maxAttempts === 'number' && input.maxAttempts > 0 ? input.maxAttempts : 5,
      relatedDraftId: input.relatedDraftId ?? null,
      relatedInboxEventId: input.relatedInboxEventId ?? null,
      handler: input.handler ?? null,
      routeResult: input.routeResult ?? null,
      idempotencyKey: input.idempotencyKey ?? null,
    },
  })
  return ownerView(created)
}

export async function markSending(id: string, chatId: string) {
  const r = await prisma.telegramOutboxMessage.updateMany({
    where: { id, chatId, status: { in: ['pending', 'retry_scheduled'] } },
    data: { status: 'sending', attempts: { increment: 1 }, nextAttemptAt: null },
  })
  return { ok: r.count === 1 }
}

export async function markSent(id: string, chatId: string, telegramMessageId?: string | null) {
  await prisma.telegramOutboxMessage.updateMany({
    where: { id, chatId },
    data: { status: 'sent', sentAt: new Date(), telegramMessageId: telegramMessageId ?? null, nextAttemptAt: null, errorCode: null, errorMessage: null },
  })
  return { ok: true, status: 'sent' }
}

/** Schedule a transient-failure retry with bounded backoff; exhausts to 'failed'. */
export async function markRetryScheduled(id: string, chatId: string, opts: { errorCode?: string | null; errorMessage?: string | null } = {}) {
  const row = await prisma.telegramOutboxMessage.findFirst({ where: { id, chatId } })
  if (!row) return { ok: false, status: 'unknown' }
  if (row.attempts >= row.maxAttempts) {
    await prisma.telegramOutboxMessage.update({
      where: { id },
      data: { status: 'failed', failedAt: new Date(), errorCode: opts.errorCode ?? 'MAX_ATTEMPTS', errorMessage: redact(opts.errorMessage, ERROR_MAX) || null, nextAttemptAt: null },
    })
    return { ok: true, status: 'failed' }
  }
  const nextAttemptAt = new Date(Date.now() + backoffFor(row.attempts))
  await prisma.telegramOutboxMessage.update({
    where: { id },
    data: { status: 'retry_scheduled', nextAttemptAt, errorCode: opts.errorCode ?? null, errorMessage: redact(opts.errorMessage, ERROR_MAX) || null },
  })
  return { ok: true, status: 'retry_scheduled', nextAttemptAt: nextAttemptAt.toISOString() }
}

export async function markFailed(id: string, chatId: string, opts: { errorCode?: string | null; errorMessage?: string | null } = {}) {
  await prisma.telegramOutboxMessage.updateMany({
    where: { id, chatId },
    data: { status: 'failed', failedAt: new Date(), errorCode: opts.errorCode ?? null, errorMessage: redact(opts.errorMessage, ERROR_MAX) || null, nextAttemptAt: null },
  })
  return { ok: true, status: 'failed' }
}

/** Due messages to (re)send: pending (never tried) or retry_scheduled past nextAttemptAt. */
export async function listDueOutboxMessages(limit = 20) {
  const now = new Date()
  const rows = await prisma.telegramOutboxMessage.findMany({
    where: {
      OR: [
        { status: 'pending' },
        { status: 'retry_scheduled', nextAttemptAt: { lte: now } },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: Math.min(50, Math.max(1, limit)),
  })
  return rows.map(ownerView)
}
