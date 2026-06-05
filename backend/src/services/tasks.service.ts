import prisma from '../utils/prisma'
import { assertClientOwned, assertDealOwned } from '../utils/ownership'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks service (TASKS-SERVICE-EXTRACT-1 / BL-189)
//
// Extracted from controllers/tasks.controller.ts to bring tasks in line with
// the rest of the domains (clients/deals/properties/admin/analytics already
// delegate to a *.service.ts). No API behavior change — same Prisma where
// clauses, same include/select, same orderBy, same null handling, same
// mapTask output. Controller now translates semantic errors to HTTP codes.
//
// Semantic errors thrown by this service:
//   - TITLE_REQUIRED   — create payload missing/blank title (controller → 400)
//   - DEAL_NOT_OWNED   — bubbles up from assertDealOwned (controller → 404)
//   - CLIENT_NOT_OWNED — bubbles up from assertClientOwned (controller → 404)
//   - TASK_NOT_FOUND   — update/delete target not owned by user (controller → 404)
// ─────────────────────────────────────────────────────────────────────────────

// ── Types ────────────────────────────────────────────────────────────────────

type MapTaskInput = {
  id: string
  dealId: string | null
  clientId: string | null
  userId: string
  title: string
  description?: string | null
  priority?: string
  status: string
  dueDate: Date | null
  completedAt: Date | null
  createdAt: Date
  client?: { id: string; fullName: string; phone: string; email: string } | null
  deal?: { id: string; budget: number | null; status: string } | null
}

export type CreateTaskInput = {
  title?: unknown
  description?: unknown
  priority?: unknown
  dueAt?: unknown
  dealId?: unknown
  clientId?: unknown
}

export type UpdateTaskInput = {
  status?: string
  title?: string
  description?: string | null
  priority?: string
  dueAt?: string | null
}

// ── Constants ────────────────────────────────────────────────────────────────

const TASK_INCLUDE = {
  client: { select: { id: true, fullName: true, phone: true, email: true } },
  deal: { select: { id: true, budget: true, status: true } },
} as const

const TASK_ORDER_BY = [{ dueDate: 'asc' }, { createdAt: 'desc' }] as const

const PRIORITY_VALUES = ['low', 'medium', 'high'] as const

// ── Response mapper ──────────────────────────────────────────────────────────

export function mapTask(task: MapTaskInput) {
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

// ── CRUD ─────────────────────────────────────────────────────────────────────

export async function listTasks(userId: string) {
  const tasks = await prisma.dealTask.findMany({
    where: { userId },
    include: TASK_INCLUDE,
    orderBy: [...TASK_ORDER_BY],
  })
  return tasks.map(mapTask)
}

export async function createTask(userId: string, input: CreateTaskInput) {
  const { title, dueAt, dealId, clientId, priority, description } = input
  if (!title || typeof title !== 'string' || !title.trim()) {
    throw new Error('TITLE_REQUIRED')
  }
  if (dealId) {
    await assertDealOwned(String(dealId), userId)
  }
  const resolvedClientId = typeof clientId === 'string' && clientId.trim() ? clientId.trim() : null
  if (resolvedClientId) {
    await assertClientOwned(resolvedClientId, userId)
  }
  const task = await prisma.dealTask.create({
    data: {
      userId,
      dealId: dealId ? String(dealId) : null,
      clientId: resolvedClientId,
      title: String(title).trim(),
      description: typeof description === 'string' && description.trim() ? description.trim().slice(0, 2000) : null,
      priority: typeof priority === 'string' && (PRIORITY_VALUES as readonly string[]).includes(priority) ? priority : 'medium',
      dueDate: typeof dueAt === 'string' && dueAt ? new Date(dueAt) : null,
    },
    include: TASK_INCLUDE,
  })
  return mapTask(task)
}

export async function updateTask(userId: string, id: string, input: UpdateTaskInput) {
  const { status, title, description, priority, dueAt } = input

  const existing = await prisma.dealTask.findFirst({ where: { id, userId } })
  if (!existing) {
    throw new Error('TASK_NOT_FOUND')
  }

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
    include: TASK_INCLUDE,
  })
  return mapTask(task)
}

export async function deleteTask(userId: string, id: string) {
  const existing = await prisma.dealTask.findFirst({ where: { id, userId } })
  if (!existing) {
    throw new Error('TASK_NOT_FOUND')
  }
  await prisma.dealTask.delete({ where: { id } })
}
