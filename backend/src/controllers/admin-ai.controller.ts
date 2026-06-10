import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { logger } from '../utils/logger'
import { respondError } from '../utils/respond-error'
import { adminAiRuntimeService, type AdminAiJobsFilters } from '../services/adminAiRuntime.service'
import { AiJobNotFoundError, AiJobInvalidInputError, AiJobAlreadyTerminalError, isAiRuntimeEnabled } from '../services/ai-runtime'

// ─────────────────────────────────────────────────────────────────────────────
// Admin AI Runtime controller (ADMIN-VISIBILITY-1)
//
// Admin-only observability + two guarded controls over the AI job queue. Behind
// isAdminMiddleware (wired in admin.routes.ts). NEVER calls a provider, NEVER
// charges, NEVER enqueues a NEW job. All shaping/guards live in the service.
// ─────────────────────────────────────────────────────────────────────────────

function parseTriBool(value: unknown): boolean | undefined {
  if (value === 'true' || value === '1') return true
  if (value === 'false' || value === '0') return false
  return undefined
}
function parseBool(value: unknown): boolean {
  return value === 'true' || value === '1'
}

function readFilters(req: AuthRequest): AdminAiJobsFilters {
  const q = req.query
  return {
    status: typeof q.status === 'string' ? q.status : undefined,
    taskType: typeof q.taskType === 'string' ? q.taskType : undefined,
    userId: typeof q.userId === 'string' ? q.userId : undefined,
    from: typeof q.from === 'string' ? q.from : undefined,
    to: typeof q.to === 'string' ? q.to : undefined,
    hasCharge: parseTriBool(q.hasCharge),
    hasInsight: parseTriBool(q.hasInsight),
    failedOnly: parseBool(q.failedOnly),
    stuckOnly: parseBool(q.stuckOnly),
    page: q.page ? Number(q.page) : undefined,
    pageSize: q.pageSize ? Number(q.pageSize) : undefined,
  }
}

export async function listJobs(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const result = await adminAiRuntimeService.listAiJobs(readFilters(req))
    return res.json(result)
  } catch (err) {
    logger.error('admin: не удалось загрузить AI-задачи', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось загрузить AI-задачи')
  }
}

export async function jobDetail(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const detail = await adminAiRuntimeService.getAiJobDetail(String(req.params.id))
    return res.json(detail)
  } catch (err) {
    if (err instanceof AiJobNotFoundError) return respondError(res, 404, 'AI-задача не найдена')
    logger.error('admin: не удалось загрузить AI-задачу', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось загрузить AI-задачу')
  }
}

export async function queueHealth(_req: AuthRequest, res: Response): Promise<Response> {
  try {
    return res.json(await adminAiRuntimeService.getQueueHealth())
  } catch (err) {
    logger.error('admin: не удалось загрузить состояние очереди', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось загрузить состояние очереди')
  }
}

export async function retryJob(req: AuthRequest, res: Response): Promise<Response> {
  // KILL-SWITCH-1: re-queue is pointless (and could pile up) while the runtime is
  // off — reject explicitly. Cancel stays allowed (it prevents work).
  if (!isAiRuntimeEnabled()) {
    return respondError(res, 503, 'AI Runtime отключён — перезапуск недоступен', { code: 'AI_RUNTIME_DISABLED' })
  }
  try {
    const detail = await adminAiRuntimeService.requeueFailedAiJob(String(req.params.id))
    return res.json(detail)
  } catch (err) {
    if (err instanceof AiJobNotFoundError) return respondError(res, 404, 'AI-задача не найдена')
    if (err instanceof AiJobInvalidInputError) return respondError(res, 409, err.message, { code: 'AI_JOB_NOT_RETRYABLE' })
    logger.error('admin: не удалось перезапустить AI-задачу', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось перезапустить AI-задачу')
  }
}

export async function cancelJob(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const detail = await adminAiRuntimeService.cancelAiJobAdmin(String(req.params.id))
    return res.json(detail)
  } catch (err) {
    if (err instanceof AiJobNotFoundError) return respondError(res, 404, 'AI-задача не найдена')
    if (err instanceof AiJobAlreadyTerminalError) return respondError(res, 409, 'AI-задача уже завершена', { code: 'AI_JOB_ALREADY_TERMINAL' })
    logger.error('admin: не удалось отменить AI-задачу', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось отменить AI-задачу')
  }
}
