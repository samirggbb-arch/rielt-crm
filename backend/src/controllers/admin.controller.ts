import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as adminService from '../services/admin.service'
import * as adminBillingService from '../services/adminBilling.service'
import * as adminAiFinanceService from '../services/adminAiFinance.service'
import * as telegramInboxEventService from '../services/telegram-inbox-event.service'
import {
  GrantPlanSchema,
  RevokePlanSchema,
  GrantCoinsSchema,
  RevokeCoinsSchema,
  RevokeAvailableCoinsSchema,
  BlockAiSchema,
  UnblockAiSchema,
  SetMonthlyLimitSchema,
  PaginationSchema,
} from '../validators/admin.validator'

async function hasAdminAccess(req: AuthRequest) {
  return adminService.checkAdminAccess(req.userId!, req.userEmail)
}

function notFound(res: Response, msg: string) {
  res.status(404).json({ error: msg })
}

function badRequest(res: Response, msg: string) {
  res.status(400).json({ error: msg })
}

function parseBody<T>(schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } } }, body: unknown): { ok: true; data: T } | { ok: false; message: string } {
  const result = schema.safeParse(body)
  if (!result.success) {
    return { ok: false, message: result.error.issues[0]?.message ?? 'Validation error' }
  }
  return { ok: true, data: result.data }
}

function handleServiceError(res: Response, err: unknown, fallback: string) {
  if (err instanceof Error) {
    if (err.message === 'USER_NOT_FOUND') { notFound(res, 'User not found'); return }
    if (err.message === 'AI_ACCOUNT_NOT_FOUND') { notFound(res, 'AI credit account not found'); return }
  }
  res.status(500).json({ error: fallback })
}

export async function access(req: AuthRequest, res: Response) {
  try {
    const isAdmin = await hasAdminAccess(req)
    res.json({ isAdmin })
  } catch {
    res.json({ isAdmin: false })
  }
}

export async function overview(req: AuthRequest, res: Response) {
  try {
    const allowed = await hasAdminAccess(req)
    if (!allowed) {
      res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
      return
    }

    const result = await adminService.getAdminOverview()
    res.json(result)
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
      res.status(503).json({ error: 'Supabase не настроен' })
      return
    }
    res.status(500).json({ error: 'Не удалось загрузить админ-панель' })
  }
}

export async function grantAccess(req: AuthRequest, res: Response) {
  const allowed = await hasAdminAccess(req)
  if (!allowed) {
    res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
    return
  }
  res.status(501).json({
    error: 'Управление доступом через панель пока недоступно. Добавьте email в переменную окружения ADMIN_EMAILS на сервере.',
  })
}

// ── Billing: user list ────────────────────────────────────────────────────────

export async function listUsers(req: AuthRequest, res: Response) {
  try {
    const pagination = PaginationSchema.safeParse(req.query)
    const { page, limit } = pagination.success ? pagination.data : { page: 1, limit: 20 }
    const result = await adminService.listAdminUsers(page, limit)
    res.json(result)
  } catch {
    res.status(500).json({ error: 'Не удалось загрузить список пользователей' })
  }
}

export async function getUserBilling(req: AuthRequest, res: Response) {
  try {
    const result = await adminService.getUserBilling(req.params['id'] as string)
    res.json(result)
  } catch (err) {
    handleServiceError(res, err, 'Не удалось загрузить данные пользователя')
  }
}

// ── Billing: plan management ──────────────────────────────────────────────────

export async function grantPlan(req: AuthRequest, res: Response) {
  const parsed = parseBody(GrantPlanSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminGrantPlan(req.userId!, req.params['id'] as string, parsed.data.plan, parsed.data.reason)
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось назначить тариф')
  }
}

export async function revokePlan(req: AuthRequest, res: Response) {
  const parsed = parseBody(RevokePlanSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminRevokePlan(req.userId!, req.params['id'] as string, parsed.data.reason)
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось отозвать тариф')
  }
}

// ── Billing: coin management ──────────────────────────────────────────────────

export async function grantCoins(req: AuthRequest, res: Response) {
  const parsed = parseBody(GrantCoinsSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminGrantCoins(req.userId!, req.params['id'] as string, parsed.data.amount, parsed.data.reason)
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось начислить монеты')
  }
}

export async function revokeCoins(req: AuthRequest, res: Response) {
  const parsed = parseBody(RevokeCoinsSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    const result = await adminBillingService.adminRevokeCoins(req.userId!, req.params['id'] as string, parsed.data.amount, parsed.data.reason)
    res.json({ ok: true, ...result })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось списать монеты')
  }
}

export async function revokeAvailableCoins(req: AuthRequest, res: Response) {
  const parsed = parseBody(RevokeAvailableCoinsSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    const result = await adminBillingService.adminRevokeAvailableCoins(
      req.userId!,
      req.params['id'] as string,
      parsed.data.amount,
      parsed.data.reason,
    )
    res.json({ ok: true, ...result })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось списать монеты')
  }
}

// ── Billing: monthly limit override ──────────────────────────────────────────

export async function setMonthlyCoinsLimit(req: AuthRequest, res: Response) {
  const parsed = parseBody(SetMonthlyLimitSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminSetMonthlyCoinsLimit(
      req.userId!,
      req.params['id'] as string,
      parsed.data.monthlyLimit,
      parsed.data.reason,
    )
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось изменить месячный лимит')
  }
}

// ── Billing: AI block / unblock ───────────────────────────────────────────────

export async function blockAi(req: AuthRequest, res: Response) {
  const parsed = parseBody(BlockAiSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminBlockAi(req.userId!, req.params['id'] as string, parsed.data.reason)
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось заблокировать AI')
  }
}

export async function unblockAi(req: AuthRequest, res: Response) {
  const parsed = parseBody(UnblockAiSchema, req.body)
  if (!parsed.ok) { badRequest(res, parsed.message); return }
  try {
    await adminBillingService.adminUnblockAi(req.userId!, req.params['id'] as string, parsed.data.reason)
    res.json({ ok: true })
  } catch (err) {
    handleServiceError(res, err, 'Не удалось разблокировать AI')
  }
}

// ── Billing: read-only history ────────────────────────────────────────────────

export async function getUserLedger(req: AuthRequest, res: Response) {
  try {
    const pagination = PaginationSchema.safeParse(req.query)
    const { page, limit } = pagination.success ? pagination.data : { page: 1, limit: 20 }
    const result = await adminService.getUserLedger(req.params['id'] as string, page, limit)
    res.json(result)
  } catch (err) {
    handleServiceError(res, err, 'Не удалось загрузить историю транзакций')
  }
}

export async function getUserAuditLog(req: AuthRequest, res: Response) {
  try {
    const pagination = PaginationSchema.safeParse(req.query)
    const { page, limit } = pagination.success ? pagination.data : { page: 1, limit: 20 }
    const result = await adminService.getUserAuditLog(req.params['id'] as string, page, limit)
    res.json(result)
  } catch (err) {
    handleServiceError(res, err, 'Не удалось загрузить журнал действий')
  }
}

// TELEGRAM-INBOX-EVENT-LOG-1 — admin per-user Telegram inbound logs (operational/
// debug). Admin-guarded (isAdminMiddleware on the route); strictly filtered by the
// :id userId; secret-safe projection (no tokens/headers/payload).
export async function getUserTelegramLogs(req: AuthRequest, res: Response) {
  try {
    const pagination = PaginationSchema.safeParse(req.query)
    const { page, limit } = pagination.success ? pagination.data : { page: 1, limit: 20 }
    const q = req.query as Record<string, unknown>
    const result = await telegramInboxEventService.listTelegramInboxEventsForUser({
      userId: req.params['id'] as string,
      handler: q['handler'] ? String(q['handler']) : null,
      routeResult: q['routeResult'] ? String(q['routeResult']) : null,
      from: q['from'] ? String(q['from']) : null,
      to: q['to'] ? String(q['to']) : null,
      page,
      limit,
    })
    res.json(result)
  } catch (err) {
    handleServiceError(res, err, 'Не удалось загрузить Telegram-логи')
  }
}

// ── AI Finance dashboard ──────────────────────────────────────────────────────

export async function getAiFinanceSummary(req: AuthRequest, res: Response) {
  try {
    const { from, to, userId, model, status } = req.query as Record<string, string | undefined>
    const result = await adminAiFinanceService.getAiFinanceSummary({ from, to, userId, model, status })
    res.json(result)
  } catch {
    res.status(500).json({ error: 'Не удалось загрузить финансовую сводку AI' })
  }
}

export async function getAiFinanceUsage(req: AuthRequest, res: Response) {
  try {
    const { from, to, userId, model, status, page, pageSize } = req.query as Record<string, string | undefined>
    const result = await adminAiFinanceService.getAiFinanceUsage({
      from,
      to,
      userId,
      model,
      status,
      page: page ? parseInt(page, 10) : 1,
      pageSize: pageSize ? parseInt(pageSize, 10) : 50,
    })
    res.json(result)
  } catch {
    res.status(500).json({ error: 'Не удалось загрузить таблицу использования AI' })
  }
}

export async function exportAiFinanceCsv(req: AuthRequest, res: Response) {
  try {
    const { from, to, userId, model, status } = req.query as Record<string, string | undefined>
    const rows = await adminAiFinanceService.getAiFinanceCsvRows({ from, to, userId, model, status })
    const csv = adminAiFinanceService.buildCsvContent(rows)
    const date = new Date().toISOString().slice(0, 10)
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="ai-finance-${date}.csv"`)
    res.send(csv)
  } catch {
    res.status(500).json({ error: 'Не удалось сформировать CSV' })
  }
}

// ── Access management (existing) ──────────────────────────────────────────────

export async function revokeAccess(req: AuthRequest, res: Response) {
  const allowed = await hasAdminAccess(req)
  if (!allowed) {
    res.status(403).json({ error: 'Недостаточно прав для админ-панели' })
    return
  }
  res.status(501).json({
    error: 'Отзыв доступа через панель пока недоступен. Удалите email из ADMIN_EMAILS на сервере.',
  })
}
