import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as tasksService from '../services/tasks.service'
import {
  TaskValidationError,
  validateCreateTaskBody,
  validateUpdateTaskBody,
} from '../validators/tasks.validator'
import { logger } from '../utils/logger'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks HTTP controller.
//
// Service logic moved to services/tasks.service.ts in
// TASKS-SERVICE-EXTRACT-1 / BL-189. Request validation moved to
// validators/tasks.validator.ts in TASKS-VALIDATOR-EXTRACT-1 / BL-190.
// This file now only translates HTTP ↔ service: validate body, call
// service, map semantic errors to status codes, return response.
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
//   anything else    → 500 { error: <handler-specific message> }
// ─────────────────────────────────────────────────────────────────────────────

export async function list(req: AuthRequest, res: Response) {
  try {
    const tasks = await tasksService.listTasks(req.userId!)
    res.json(tasks)
  } catch (err) {
    logger.error('Failed to fetch tasks', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to fetch tasks' })
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const body = validateCreateTaskBody(req.body)
    const task = await tasksService.createTask(req.userId!, body)
    res.status(201).json(task)
  } catch (err) {
    if (err instanceof TaskValidationError) {
      return res.status(400).json({ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: err.details })
    }
    if (err instanceof Error && err.message === 'TITLE_REQUIRED') {
      return res.status(400).json({ error: 'Title required' })
    }
    if (err instanceof Error && err.message === 'DEAL_NOT_OWNED') {
      return res.status(404).json({ error: 'Deal not found' })
    }
    if (err instanceof Error && err.message === 'CLIENT_NOT_OWNED') {
      return res.status(404).json({ error: 'Client not found' })
    }
    logger.error('Failed to create task', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to create task' })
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
      return res.status(400).json({ error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details: err.details })
    }
    if (err instanceof Error && err.message === 'TASK_NOT_FOUND') {
      return res.status(404).json({ error: 'Task not found' })
    }
    logger.error('Failed to update task', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to update task' })
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    await tasksService.deleteTask(req.userId!, id)
    res.json({ success: true })
  } catch (err) {
    if (err instanceof Error && err.message === 'TASK_NOT_FOUND') {
      return res.status(404).json({ error: 'Task not found' })
    }
    logger.error('Failed to delete task', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to delete task' })
  }
}
