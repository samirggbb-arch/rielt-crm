import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as tasksService from '../services/tasks.service'
import {
  TaskValidationError,
  validateCreateTaskBody,
  validateUpdateTaskBody,
} from '../validators/tasks.validator'
import { logger } from '../utils/logger'
import { respondError, respondValidationError } from '../utils/respond-error'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks HTTP controller.
//
// Service logic moved to services/tasks.service.ts in
// TASKS-SERVICE-EXTRACT-1 / BL-189. Request validation moved to
// validators/tasks.validator.ts in TASKS-VALIDATOR-EXTRACT-1 / BL-190.
// Error responses go through the shared `respondError` /
// `respondValidationError` helpers introduced in
// CONTROLLER-ERROR-ENVELOPE-1 / BL-191. The duplicated unexpected-error
// tail (logger.error + respondError(500, …)) was factored into the
// local helper `handleUnexpectedTaskError` in
// ERROR-CATCH-CLEANUP-1 / BL-193 — wire format byte-for-byte preserved.
//
// Why a local helper and NOT next(err) → errorMiddleware:
//   The global errorMiddleware emits a single generic 500 envelope
//   (`{ error: 'Внутренняя ошибка сервера' }`). Routing tasks 500s
//   through it would change the public message text from the
//   per-handler `'Failed to fetch tasks'` etc. that the frontend may
//   read. BL-193 explicitly forbids that, so semantic mapping AND
//   500 envelopes stay in this controller. Only the duplicated lines
//   collapse into the helper.
//
// Validation envelope on TaskValidationError (BL-190) — byte-for-byte
// the same as the previous schemas.validate() middleware:
//   400 { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: [...] }
//
// Semantic service errors mapped here:
//   TITLE_REQUIRED   → 400 { error: 'Title required' }    (defensive fallback —
//                                                          validator catches first)
//   DEAL_NOT_OWNED   → 404 { error: 'Deal not found' }
//   CLIENT_NOT_OWNED → 404 { error: 'Client not found' }
//   TASK_NOT_FOUND   → 404 { error: 'Task not found' }
//   anything else    → 500 { error: <handler-specific message> } via
//                      handleUnexpectedTaskError(res, message, err).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Centralised unexpected-error handler for this controller. Logs via
 * winston with the exact payload shape used pre-BL-193, then emits the
 * exact 500 envelope used pre-BL-193 via the shared respondError helper.
 * Caller passes the per-handler 500 message text so the public response
 * stays byte-for-byte the same as before this cleanup.
 *
 * This does NOT delegate to next(err) — see header comment for why.
 */
function handleUnexpectedTaskError(res: Response, message: string, err: unknown): void {
  logger.error(message, { error: err instanceof Error ? err.message : err })
  respondError(res, 500, message)
}

export async function list(req: AuthRequest, res: Response) {
  try {
    const tasks = await tasksService.listTasks(req.userId!)
    res.json(tasks)
  } catch (err) {
    handleUnexpectedTaskError(res, 'Failed to fetch tasks', err)
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const body = validateCreateTaskBody(req.body)
    const task = await tasksService.createTask(req.userId!, body)
    res.status(201).json(task)
  } catch (err) {
    if (err instanceof TaskValidationError) {
      return respondValidationError(res, err.details)
    }
    if (err instanceof Error && err.message === 'TITLE_REQUIRED') {
      return respondError(res, 400, 'Title required')
    }
    if (err instanceof Error && err.message === 'DEAL_NOT_OWNED') {
      return respondError(res, 404, 'Deal not found')
    }
    if (err instanceof Error && err.message === 'CLIENT_NOT_OWNED') {
      return respondError(res, 404, 'Client not found')
    }
    handleUnexpectedTaskError(res, 'Failed to create task', err)
  }
}

export async function update(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const body = validateUpdateTaskBody(req.body)
    const task = await tasksService.updateTask(req.userId!, id, body)
    res.json(task)
  } catch (err) {
    if (err instanceof TaskValidationError) {
      return respondValidationError(res, err.details)
    }
    if (err instanceof Error && err.message === 'TASK_NOT_FOUND') {
      return respondError(res, 404, 'Task not found')
    }
    handleUnexpectedTaskError(res, 'Failed to update task', err)
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    await tasksService.deleteTask(req.userId!, id)
    res.json({ success: true })
  } catch (err) {
    if (err instanceof Error && err.message === 'TASK_NOT_FOUND') {
      return respondError(res, 404, 'Task not found')
    }
    handleUnexpectedTaskError(res, 'Failed to delete task', err)
  }
}
