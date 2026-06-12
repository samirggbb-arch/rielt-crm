import prisma from '../utils/prisma'
import { logger } from '../utils/logger'

// TELEGRAM-INBOX-EVENT-LOG-1 — durable append-only log of inbound Telegram activity
// + routing result, surfaced in a per-user admin operational/debug view. Recording
// is BEST-EFFORT (never breaks the bot flow) and SECRET-SAFE: no tokens/headers, the
// text preview is truncated + redacted, error messages sanitized. NO provider/ledger.

const PREVIEW_MAX = 400
const ERROR_MAX = 200

/** Strip token-like substrings + truncate so a stored preview/error can never leak a secret. */
function redact(text: unknown, max: number): string {
  return String(text ?? '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***') // telegram bot token form
    .replace(/[A-Za-z0-9_-]{30,}/g, '***') // any long opaque token
    .slice(0, max)
}

export function sanitizeTextPreview(text: unknown): string | null {
  const t = redact(text, PREVIEW_MAX).trim()
  return t.length ? t : null
}

export function sanitizeError(text: unknown): string | null {
  const t = redact(text, ERROR_MAX).trim()
  return t.length ? t : null
}

/** Resolve the owning CRM userId from the Telegram chatId server-side (never trust the body). */
async function resolveUserIdByChatId(chatId: string): Promise<string | null> {
  try {
    const settings = await prisma.userSettings.findFirst({ where: { telegramChatId: chatId } })
    return settings?.userId ?? null
  } catch {
    return null
  }
}

export async function recordTelegramInboxEvent(input: {
  chatId: string
  telegramUserId?: string | null
  telegramMessageId?: string | null
  updateId?: string | null
  eventType: string
  textPreview?: string | null
  handler?: string | null
  routeResult?: string | null
  draftId?: string | null
  crmEntityType?: string | null
  crmEntityId?: string | null
  errorCode?: string | null
  errorMessage?: string | null
  meta?: Record<string, unknown> | null
}): Promise<{ ok: boolean }> {
  try {
    const userId = await resolveUserIdByChatId(input.chatId) // server-side; body userId is never trusted
    await prisma.telegramInboxEvent.create({
      data: {
        userId,
        chatId: input.chatId,
        telegramUserId: input.telegramUserId ?? null,
        telegramMessageId: input.telegramMessageId ?? null,
        updateId: input.updateId ?? null,
        eventType: input.eventType,
        direction: 'inbound',
        textPreview: sanitizeTextPreview(input.textPreview),
        handler: input.handler ?? null,
        routeResult: input.routeResult ?? null,
        draftId: input.draftId ?? null,
        crmEntityType: input.crmEntityType ?? null,
        crmEntityId: input.crmEntityId ?? null,
        errorCode: input.errorCode ?? null,
        errorMessage: sanitizeError(input.errorMessage),
        meta: (input.meta ?? undefined) as object | undefined,
      },
    })
    return { ok: true }
  } catch {
    logger.warn('[telegram-inbox] event write failed', { eventType: input.eventType, chatId: input.chatId })
    return { ok: false } // best-effort: never throw into the bot flow
  }
}

/** Admin: list inbox events for ONE user, paginated, newest first.
 *
 * TELEGRAM-STAGING-LIVE-SMOKE-FIXES-1 — the drawer was empty on staging despite live
 * activity. Root cause class: events whose server-side chatId→userId resolution returned
 * null (e.g. recorded around a (re)link, or a transient lookup miss) are stored with
 * userId=null and were therefore INVISIBLE to a strict `where: { userId }` query. We now
 * ALSO surface events for this user's linked Telegram chat (`chatId` + userId IS NULL),
 * and return `telegramLinked` so the UI can say "no Telegram link" instead of a silent
 * "no records". Still never trusts a body userId; never widens to other users' events.
 */
export async function listTelegramInboxEventsForUser(params: {
  userId: string
  handler?: string | null
  routeResult?: string | null
  from?: string | null
  to?: string | null
  page?: number
  limit?: number
}) {
  const page = Math.max(1, params.page || 1)
  const limit = Math.min(100, Math.max(1, params.limit || 20))

  // This user's linked Telegram chat (server-side; admin-guarded caller).
  let telegramChatId: string | null = null
  try {
    const settings = await prisma.userSettings.findUnique({ where: { userId: params.userId }, select: { telegramChatId: true } })
    telegramChatId = settings?.telegramChatId ?? null
  } catch { telegramChatId = null }

  // Match events owned by this user, OR unresolved (userId=null) events from this user's
  // own linked chat — never other users' rows.
  const ownership: Record<string, unknown>[] = [{ userId: params.userId }]
  if (telegramChatId) ownership.push({ chatId: telegramChatId, userId: null })

  const filters: Record<string, unknown> = { OR: ownership }
  if (params.handler) filters.handler = params.handler
  if (params.routeResult) filters.routeResult = params.routeResult
  const createdAt: Record<string, Date> = {}
  if (params.from) { const d = new Date(params.from); if (!Number.isNaN(d.getTime())) createdAt.gte = d }
  if (params.to) { const d = new Date(params.to); if (!Number.isNaN(d.getTime())) createdAt.lte = d }
  if (Object.keys(createdAt).length) filters.createdAt = createdAt
  const where = filters

  const [rows, total] = await Promise.all([
    prisma.telegramInboxEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.telegramInboxEvent.count({ where }),
  ])
  // Safe projection only — never expose meta/tokens/raw headers in the admin list.
  const items = rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    userId: r.userId,
    chatId: r.chatId,
    eventType: r.eventType,
    textPreview: r.textPreview,
    handler: r.handler,
    routeResult: r.routeResult,
    draftId: r.draftId,
    crmEntityType: r.crmEntityType,
    crmEntityId: r.crmEntityId,
    errorCode: r.errorCode,
    errorMessage: r.errorMessage,
  }))
  // Flat shape to match the admin AdminPaginatedResponse<T> convention (ledger/audit-log).
  // `telegramLinked` lets the UI distinguish "no Telegram link" from "no records".
  return { items, total, page, limit, totalPages: Math.ceil(total / limit), telegramLinked: telegramChatId != null }
}
