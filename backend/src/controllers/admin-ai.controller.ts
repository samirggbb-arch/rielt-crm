import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { logger } from '../utils/logger'
import { respondError } from '../utils/respond-error'
import { adminAiRuntimeService, type AdminAiJobsFilters } from '../services/adminAiRuntime.service'
import {
  AiJobNotFoundError,
  AiJobInvalidInputError,
  AiJobAlreadyTerminalError,
  isAiRuntimeEnabled,
  aiRuntimeControl,
  aiRuntimeSafety,
  type RuntimeControlPatch,
} from '../services/ai-runtime'
import { auditLog } from '../services/audit-log.service'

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

// ── Soft runtime controls (ADMIN-AI-RUNTIME-CONTROLS-1) ───────────────────────
//
// Read + write the SOFT, application-level AI Runtime switches. These sit ON TOP
// of the hard env gates (Coolify) — the admin can only NARROW, never widen. The
// endpoints NEVER call a provider, NEVER charge, NEVER enqueue, and expose no
// secrets (only flags/limits/spend + the safe reason text).

/** Combined controls + safety snapshot: hard env gates, soft switches, effective status, budget, meta. */
async function buildControlsResponse() {
  const [status, control] = await Promise.all([
    aiRuntimeSafety.getAiRuntimeSafetyStatus(),
    aiRuntimeControl.getAiRuntimeControl(),
  ])
  return {
    ...status,
    control: {
      reason: control.reason,
      updatedByUserId: control.updatedByUserId,
      updatedAt: control.updatedAt,
    },
  }
}

/** Validate the PATCH body into a safe patch. Returns null when no recognized field is present. */
function parseControlsPatch(body: unknown): RuntimeControlPatch | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const patch: RuntimeControlPatch = {}
  for (const key of ['softRuntimeEnabled', 'softWorkerEnabled', 'emergencyStop'] as const) {
    if (b[key] !== undefined) {
      if (typeof b[key] !== 'boolean') return null
      patch[key] = b[key] as boolean
    }
  }
  if (b.reason !== undefined) {
    if (b.reason !== null && typeof b.reason !== 'string') return null
    patch.reason = (b.reason as string | null) ?? null
  }
  const hasFlag = patch.softRuntimeEnabled !== undefined || patch.softWorkerEnabled !== undefined || patch.emergencyStop !== undefined
  return hasFlag ? patch : null
}

export async function getRuntimeControls(_req: AuthRequest, res: Response): Promise<Response> {
  try {
    return res.json(await buildControlsResponse())
  } catch (err) {
    logger.error('admin: не удалось загрузить контроль AI Runtime', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось загрузить контроль AI Runtime')
  }
}

export async function updateRuntimeControls(req: AuthRequest, res: Response): Promise<Response> {
  const patch = parseControlsPatch(req.body)
  if (!patch) {
    return respondError(res, 400, 'Укажите хотя бы один из: softRuntimeEnabled, softWorkerEnabled, emergencyStop (boolean)')
  }
  try {
    const before = await aiRuntimeControl.getAiRuntimeControl()
    const after = await aiRuntimeControl.updateAiRuntimeControl(patch, req.userId ?? null)
    // Audit the change (actor + before/after + reason). auditLog scrubs sensitive
    // keys; this metadata carries only booleans + a free-text reason (no secrets).
    await auditLog({
      eventType: 'ai_runtime_controls_updated',
      category: 'admin',
      actorUserId: req.userId,
      entityType: 'ai_runtime_control',
      severity: patch.emergencyStop === true ? 'warn' : 'info',
      metadata: {
        before: { softRuntimeEnabled: before.softRuntimeEnabled, softWorkerEnabled: before.softWorkerEnabled, emergencyStop: before.emergencyStop },
        after: { softRuntimeEnabled: after.softRuntimeEnabled, softWorkerEnabled: after.softWorkerEnabled, emergencyStop: after.emergencyStop },
        reason: after.reason,
      },
    })
    return res.json(await buildControlsResponse())
  } catch (err) {
    logger.error('admin: не удалось изменить контроль AI Runtime', { error: err instanceof Error ? err.message : err })
    return respondError(res, 500, 'Не удалось изменить контроль AI Runtime')
  }
}
