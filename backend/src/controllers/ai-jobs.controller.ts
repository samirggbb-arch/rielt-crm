import type { Response, NextFunction } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import { logger } from '../utils/logger'
import { respondError, respondValidationError } from '../utils/respond-error'
import {
  aiJobQueue,
  aiJobBilling,
  aiInsightCache,
  aiRuntimeControl,
  isAiRuntimeEnabled,
  WEEKLY_REPORT_TASK_TYPE,
  WEEKLY_REPORT_SCOPE_TYPE,
  WEEKLY_REPORT_INSIGHT_TYPE,
  AiJobNotFoundError,
  AiJobForbiddenError,
  AiJobInvalidInputError,
  AiJobInvalidTransitionError,
  AiJobAlreadyTerminalError,
  AiJobInsufficientCreditsError,
  AiJobBillingBlockedError,
} from '../services/ai-runtime'
import {
  validateCreateAiJobBody,
  validateListAiJobsQuery,
  AiJobApiValidationError,
} from '../validators/ai-jobs.validator'

// ─────────────────────────────────────────────────────────────────────────────
// AI job API controllers (AI-RUNTIME-JOB-API-1 / BL-198d)
//
// Thin authenticated surface over the BL-198b queue adapter (`aiJobQueue`).
// Users create / read / list / request-cancel their own AI jobs. Ownership is
// always scoped to `req.userId`. This controller is deliberately inert about
// execution:
//   - NO AI provider / EU-gateway / Anthropic / claude.service calls.
//   - NO credit spend / reserve / ledger writes / charge-latch field.
//   - NO worker startup — it never imports or calls the worker lifecycle.
// Charging and provider execution arrive in later owner-gated blocks
// (BL-198e ledger integration; worker boot wiring). `lead_parsing` is
// unaffected and stays synchronous.
//
// The whole surface is gated by `requireAiRuntimeEnabled`: when
// AI_RUNTIME_ENABLED is not truthy every route returns 503 AI_RUNTIME_DISABLED
// and the adapter is never touched (no silent enqueue while disabled).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Route guard: refuse the entire /api/ai/jobs surface unless the AI Runtime
 * is switched on. Returns 503 with a typed `AI_RUNTIME_DISABLED` code and does
 * NOT call the adapter / enqueue / charge / start any worker. Applied per
 * jobs-route so the existing sync `/api/ai/balance` endpoint is unaffected.
 */
export function requireAiRuntimeEnabled(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isAiRuntimeEnabled()) {
    return respondError(res, 503, 'AI Runtime отключён', { code: 'AI_RUNTIME_DISABLED' })
  }
  next()
}

/** Shared 500 tail — log + bare `{ error }` envelope, never leak internals. */
function handleUnexpected(res: Response, message: string, err: unknown): Response {
  logger.error(message, { error: err instanceof Error ? err.message : err })
  return respondError(res, 500, message)
}

/**
 * Map cross-user / missing access to a single 404 so a caller can never use
 * the API to distinguish "exists but not yours" from "does not exist".
 */
function isHiddenAccessError(err: unknown): boolean {
  return err instanceof AiJobNotFoundError || err instanceof AiJobForbiddenError
}

// ── POST /api/ai/jobs ─────────────────────────────────────────────────────────

/**
 * Create (enqueue) an AI job for the authenticated user. Validates the body
 * (only `worker_skeleton_echo` is accepted in BL-198d), enqueues via the
 * adapter (idempotent on idempotencyKey), then returns the safe DTO. 201 for a
 * freshly created job, 200 when an existing job was returned by idempotency.
 * Never charges, never calls a provider.
 */
export async function createJob(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const body = validateCreateAiJobBody(req.body)
    // SOFT admin gate (ADMIN-AI-RUNTIME-CONTROLS-1): the hard env gate is already
    // enforced by requireAiRuntimeEnabled middleware; this rejects when an admin
    // has paused new AI job creation (or hit emergency stop) — BEFORE any preflight
    // or enqueue. No charge, no provider, no ledger, no job row created.
    const softControl = await aiRuntimeControl.getAiRuntimeControl()
    if (!softControl.softRuntimeEnabled || softControl.emergencyStop) {
      return respondError(res, 503, 'AI Runtime приостановлен администратором', { code: 'AI_RUNTIME_ADMIN_DISABLED' })
    }
    // Billing pre-flight (charges NOTHING). A non-billable task (worker_skeleton_echo)
    // passes immediately without a balance check; a billable task (weekly_report) is
    // balance/block-checked BEFORE enqueue — blocked → 403, insufficient → 402.
    await aiJobBilling.checkAiJobBillingPreflight({ userId: req.userId!, taskType: body.taskType })
    const result = await aiJobQueue.enqueueAiJob({
      userId: req.userId!,
      taskType: body.taskType,
      payload: body.payload,
      idempotencyKey: body.idempotencyKey,
      priority: body.priority,
      runAfter: body.runAfter ? new Date(body.runAfter) : undefined,
    })
    // weekly_report feeds the dashboard insight cache — mark it GENERATING on an
    // explicit create so a page refresh shows the in-progress state (persistent,
    // survives reload). Best-effort: a cache-status write must never fail the
    // enqueue response. NO charge, NO provider — just a status upsert (BL-198k).
    if (body.taskType === WEEKLY_REPORT_TASK_TYPE) {
      try {
        await aiInsightCache.markAiInsightGenerating({
          userId: req.userId!,
          scopeType: WEEKLY_REPORT_SCOPE_TYPE,
          insightType: WEEKLY_REPORT_INSIGHT_TYPE,
          generatedByJobId: result.id,
        })
      } catch (markErr) {
        logger.error('Не удалось пометить AI-инсайт как GENERATING (job создан)', {
          jobId: result.id,
          error: markErr instanceof Error ? markErr.message : markErr,
        })
      }
    }
    // Return the full safe DTO (taskType/status/createdAt/…) for the new or
    // deduped job. getAiTaskStatus is ownership-scoped to the same user.
    const dto = await aiJobQueue.getAiTaskStatus({ jobId: result.id, userId: req.userId! })
    return res.status(result.deduped ? 200 : 201).json({ ...dto, deduped: result.deduped })
  } catch (err) {
    if (err instanceof AiJobApiValidationError) return respondValidationError(res, err.details)
    if (err instanceof AiJobInsufficientCreditsError) {
      return respondError(res, 402, 'Недостаточно Comisio Coins для этой AI-задачи', { code: 'INSUFFICIENT_CREDITS' })
    }
    if (err instanceof AiJobBillingBlockedError) {
      return respondError(res, 403, 'AI-функции заблокированы для аккаунта', { code: 'AI_BLOCKED' })
    }
    if (err instanceof AiJobInvalidInputError) return respondError(res, 400, err.message)
    return handleUnexpected(res, 'Не удалось создать AI-задачу', err)
  }
}

// ── GET /api/ai/jobs/:id ──────────────────────────────────────────────────────

/**
 * Return the safe status DTO for one job the caller owns. A job belonging to
 * another user is reported as 404 (indistinguishable from "not found").
 */
export async function getJob(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const id = req.params['id'] as string
    const dto = await aiJobQueue.getAiTaskStatus({ jobId: id, userId: req.userId! })
    return res.json(dto)
  } catch (err) {
    if (isHiddenAccessError(err)) return respondError(res, 404, 'AI-задача не найдена')
    return handleUnexpected(res, 'Не удалось получить AI-задачу', err)
  }
}

// ── GET /api/ai/jobs ──────────────────────────────────────────────────────────

/**
 * List the authenticated user's jobs (safe DTOs only). Supports `limit`
 * (default in the adapter), `status`, `taskType`, and `beforeId` keyset paging.
 */
export async function listJobs(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const query = validateListAiJobsQuery(req.query)
    const jobs = await aiJobQueue.listUserAiJobs({
      userId: req.userId!,
      limit: query.limit,
      status: query.status,
      taskType: query.taskType,
      beforeId: query.beforeId,
    })
    return res.json({ jobs })
  } catch (err) {
    if (err instanceof AiJobApiValidationError) return respondValidationError(res, err.details)
    return handleUnexpected(res, 'Не удалось загрузить AI-задачи', err)
  }
}

// ── DELETE /api/ai/jobs/:id ───────────────────────────────────────────────────

/**
 * Request cancellation of a job the caller owns. QUEUED jobs are cancelled
 * immediately; RUNNING/RETRYING jobs get a cooperative cancel request (the
 * future worker honours it at an attempt boundary). Already-terminal jobs map
 * to 409. This NEVER kills a process or touches worker runtime.
 */
export async function cancelJob(req: AuthRequest, res: Response): Promise<Response> {
  try {
    const id = req.params['id'] as string
    const dto = await aiJobQueue.cancelAiJob({ jobId: id, userId: req.userId! })
    return res.json(dto)
  } catch (err) {
    if (isHiddenAccessError(err)) return respondError(res, 404, 'AI-задача не найдена')
    if (err instanceof AiJobAlreadyTerminalError) {
      return respondError(res, 409, 'AI-задача уже завершена', { code: 'AI_JOB_ALREADY_TERMINAL' })
    }
    if (err instanceof AiJobInvalidTransitionError) {
      return respondError(res, 409, 'AI-задачу нельзя отменить', { code: 'AI_JOB_INVALID_TRANSITION' })
    }
    return handleUnexpected(res, 'Не удалось отменить AI-задачу', err)
  }
}
