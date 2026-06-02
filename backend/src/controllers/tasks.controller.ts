import type { Response } from 'express'
import type { AuthRequest } from '../middleware/auth.middleware'
import prisma from '../utils/prisma'
import { assertClientOwned, assertDealOwned } from '../utils/ownership'
import { logger } from '../utils/logger'

function mapTask(task: {
  id: string; dealId: string | null; clientId: string | null; userId: string; title: string
  description?: string | null; priority?: string
  status: string; dueDate: Date | null; completedAt: Date | null; createdAt: Date
  client?: { id: string; fullName: string; phone: string; email: string } | null
  deal?: { id: string; budget: number | null; status: string } | null
}) {
  return {
    id: task.id,
    userId: task.userId,
    dealId: task.dealId,
    clientId: task.clientId,
    title: task.title,
    description: task.description ?? null,
    status: task.status,
    priority: task.priority ?? 'medium',
    dueAt: task.dueDate ? task.dueDate.toISOString() : null,
    completedAt: task.completedAt ? task.completedAt.toISOString() : null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.createdAt.toISOString(),
    client: task.client
      ? { id: task.client.id, fullName: task.client.fullName, phone: task.client.phone, email: task.client.email }
      : null,
    deal: task.deal
      ? { id: task.deal.id, amount: task.deal.budget ?? 0, status: task.deal.status }
      : null,
  }
}

export async function list(req: AuthRequest, res: Response) {
  try {
    const tasks = await prisma.dealTask.findMany({
      where: { userId: req.userId! },
      include: {
        client: { select: { id: true, fullName: true, phone: true, email: true } },
        deal: { select: { id: true, budget: true, status: true } },
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
    })
    res.json(tasks.map(mapTask))
  } catch (err) {
    logger.error('Failed to fetch tasks', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to fetch tasks' })
  }
}

export async function create(req: AuthRequest, res: Response) {
  try {
    const { title, dueAt, dealId, clientId, priority, description } = req.body
    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Title required' })
    }
    if (dealId) {
      await assertDealOwned(String(dealId), req.userId!)
    }
    const resolvedClientId = typeof clientId === 'string' && clientId.trim() ? clientId.trim() : null
    if (resolvedClientId) {
      await assertClientOwned(resolvedClientId, req.userId!)
    }
    const task = await prisma.dealTask.create({
      data: {
        userId: req.userId!,
        dealId: dealId || null,
        clientId: resolvedClientId,
        title: String(title).trim(),
        description: typeof description === 'string' && description.trim() ? description.trim().slice(0, 2000) : null,
        priority: typeof priority === 'string' && ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
        dueDate: dueAt ? new Date(dueAt) : null,
      },
      include: {
        client: { select: { id: true, fullName: true, phone: true, email: true } },
        deal: { select: { id: true, budget: true, status: true } },
      },
    })
    res.status(201).json(mapTask(task))
  } catch (err) {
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
    const { status, title, description, priority, dueAt } = req.body as {
      status?: string; title?: string; description?: string | null
      priority?: string; dueAt?: string | null
    }
    const existing = await prisma.dealTask.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return res.status(404).json({ error: 'Task not found' })

    const data: Record<string, unknown> = {}
    if (status !== undefined) {
      data['status'] = status
      data['completedAt'] = status === 'done' ? new Date() : null
    }
    if (title !== undefined) data['title'] = String(title).trim()
    if (description !== undefined) data['description'] = description ? String(description).trim().slice(0, 2000) : null
    if (priority !== undefined) data['priority'] = priority
    if (dueAt !== undefined) data['dueDate'] = dueAt ? new Date(dueAt) : null

    const task = await prisma.dealTask.update({
      where: { id },
      data,
      include: {
        client: { select: { id: true, fullName: true, phone: true, email: true } },
        deal: { select: { id: true, budget: true, status: true } },
      },
    })
    res.json(mapTask(task))
  } catch (err) {
    logger.error('Failed to update task', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to update task' })
  }
}

export async function remove(req: AuthRequest, res: Response) {
  try {
    const id = req.params['id'] as string
    const existing = await prisma.dealTask.findFirst({ where: { id, userId: req.userId! } })
    if (!existing) return res.status(404).json({ error: 'Task not found' })
    await prisma.dealTask.delete({ where: { id } })
    res.json({ success: true })
  } catch (err) {
    logger.error('Failed to delete task', { error: err instanceof Error ? err.message : err })
    res.status(500).json({ error: 'Failed to delete task' })
  }
}
