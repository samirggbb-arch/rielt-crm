import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import * as tasksService from '../services/tasks.service'
import { logger } from '../utils/logger'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks HTTP controller.
//
// Logic moved to services/tasks.service.ts in TASKS-SERVICE-EXTRACT-1
// (BL-189). This file now only translates HTTP ↔ service: parse request,
// call service, map semantic errors to status codes, return response.
//
// Semantic errors mapped here:
//   TITLE_REQUIRED   → 400 { error: 'Title required' }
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
    const task = await tasksService.createTask(req.userId!, req.body)
    res.status(201).json(task)
  } catch (err) {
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
    const task = await tasksService.updateTask(req.userId!, id, req.body)
    res.json(task)
  } catch (err) {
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
