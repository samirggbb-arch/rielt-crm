import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CreateTaskSchema, UpdateTaskSchema } from '../src/validators/schemas'

// ── Inline mapTask to test the mapping contract ──────────────────────────────
// Mirrors the logic in tasks.controller.ts — kept in sync manually.
// If mapTask changes, update this mirror and any failing assertions will
// surface the divergence.

type MapTaskInput = {
  id: string; dealId: string | null; clientId: string | null; userId: string; title: string
  description?: string | null; priority?: string
  status: string; dueDate: Date | null; completedAt: Date | null; createdAt: Date
  client?: { id: string; fullName: string; phone: string; email: string } | null
  deal?: { id: string; budget: number | null; status: string } | null
}

function mapTask(task: MapTaskInput) {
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

const NOW = new Date('2026-05-31T00:00:00.000Z')

// ── 1. clientId mapping ───────────────────────────────────────────────────────

test('mapTask includes clientId from DB row', () => {
  const result = mapTask({
    id: 'task-1', dealId: null, clientId: 'client-abc', userId: 'user-1',
    title: 'Call back', description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client: null, deal: null,
  })
  assert.equal(result.clientId, 'client-abc')
  assert.equal(result.client, null)
})

test('mapTask returns clientId null when no client linked', () => {
  const result = mapTask({
    id: 'task-2', dealId: null, clientId: null, userId: 'user-1',
    title: 'Generic task', description: null, priority: 'low', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.clientId, null)
  assert.equal(result.client, null)
})

// ── 2. client relation mapping ────────────────────────────────────────────────

test('mapTask maps client relation when included', () => {
  const client = { id: 'client-abc', fullName: 'Иван Иванов', phone: '+79991234567', email: 'ivan@example.com' }
  const result = mapTask({
    id: 'task-3', dealId: null, clientId: 'client-abc', userId: 'user-1',
    title: 'Prep docs', description: null, priority: 'high', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client, deal: null,
  })
  assert.deepEqual(result.client, client)
  assert.equal(result.clientId, 'client-abc')
})

test('mapTask exposes all expected client fields', () => {
  const client = { id: 'c1', fullName: 'Тест Тестов', phone: '0', email: 'test@test.com' }
  const result = mapTask({
    id: 'task-4', dealId: null, clientId: 'c1', userId: 'u1',
    title: 'T', description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client, deal: null,
  })
  assert.ok(result.client !== null)
  assert.ok('fullName' in result.client!)
  assert.ok('phone' in result.client!)
  assert.ok('email' in result.client!)
})

// ── 3. deal-linked task still works ──────────────────────────────────────────

test('mapTask maps deal relation correctly', () => {
  const deal = { id: 'deal-1', budget: 5_000_000, status: 'active' }
  const result = mapTask({
    id: 'task-5', dealId: 'deal-1', clientId: null, userId: 'user-1',
    title: 'Site visit', description: null, priority: 'high', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, deal,
  })
  assert.equal(result.dealId, 'deal-1')
  assert.deepEqual(result.deal, { id: 'deal-1', amount: 5_000_000, status: 'active' })
  assert.equal(result.clientId, null)
  assert.equal(result.client, null)
})

test('mapTask handles null deal budget as amount 0', () => {
  const deal = { id: 'deal-2', budget: null, status: 'inquiry' }
  const result = mapTask({
    id: 'task-6', dealId: 'deal-2', clientId: null, userId: 'user-1',
    title: 'Check in', description: null, priority: 'low', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, deal,
  })
  assert.equal(result.deal!.amount, 0)
})

// ── 4. Task with both deal and client ─────────────────────────────────────────

test('mapTask supports task linked to both deal and client', () => {
  const client = { id: 'c2', fullName: 'Анна Петрова', phone: '+79009998877', email: 'anna@example.com' }
  const deal = { id: 'd2', budget: 3_000_000, status: 'active' }
  const result = mapTask({
    id: 'task-7', dealId: 'd2', clientId: 'c2', userId: 'u1',
    title: 'Meeting', description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client, deal,
  })
  assert.equal(result.clientId, 'c2')
  assert.deepEqual(result.client, client)
  assert.equal(result.dealId, 'd2')
  assert.deepEqual(result.deal, { id: 'd2', amount: 3_000_000, status: 'active' })
})

// ── 5. Status / priority defaults ────────────────────────────────────────────

test('mapTask defaults priority to medium when undefined', () => {
  const result = mapTask({
    id: 'task-8', dealId: null, clientId: null, userId: 'u1',
    title: 'Task', description: null, priority: undefined,
    status: 'open', dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.priority, 'medium')
})

test('mapTask maps dueDate to ISO string', () => {
  const dueDate = new Date('2026-06-01T09:00:00.000Z')
  const result = mapTask({
    id: 'task-9', dealId: null, clientId: null, userId: 'u1',
    title: 'Deadline task', description: null, priority: 'high',
    status: 'open', dueDate, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.dueAt, '2026-06-01T09:00:00.000Z')
})

test('mapTask returns null dueAt when no dueDate', () => {
  const result = mapTask({
    id: 'task-10', dealId: null, clientId: null, userId: 'u1',
    title: 'No due', description: null, priority: 'low',
    status: 'open', dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.dueAt, null)
})

// ── 6. updateStatus behavior (status + completedAt) ──────────────────────────

test('mapTask reflects done status with completedAt', () => {
  const completedAt = new Date('2026-05-31T12:00:00.000Z')
  const result = mapTask({
    id: 'task-11', dealId: null, clientId: null, userId: 'u1',
    title: 'Done task', description: null, priority: 'medium',
    status: 'done', dueDate: null, completedAt, createdAt: NOW,
  })
  assert.equal(result.status, 'done')
  assert.equal(result.completedAt, '2026-05-31T12:00:00.000Z')
})

test('mapTask returns null completedAt for open task', () => {
  const result = mapTask({
    id: 'task-12', dealId: null, clientId: null, userId: 'u1',
    title: 'Open task', description: null, priority: 'medium',
    status: 'open', dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.completedAt, null)
})

// ── 7. Input validation helpers (clientId coercion) ───────────────────────────

test('clientId string trimming: non-empty string is kept', () => {
  const raw = '  client-xyz  '
  const coerced = typeof raw === 'string' && raw.trim() ? raw.trim() : null
  assert.equal(coerced, 'client-xyz')
})

test('clientId string trimming: empty string becomes null', () => {
  const raw = '   '
  const coerced = typeof raw === 'string' && raw.trim() ? raw.trim() : null
  assert.equal(coerced, null)
})

test('clientId string trimming: null becomes null', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw: any = null
  const coerced = typeof raw === 'string' && raw.trim() ? raw.trim() : null
  assert.equal(coerced, null)
})

test('clientId string trimming: undefined becomes null', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const raw: any = undefined
  const coerced = typeof raw === 'string' && raw.trim() ? raw.trim() : null
  assert.equal(coerced, null)
})

// ── 8. CreateTaskSchema includes clientId (regression guard) ──────────────────

test('CreateTaskSchema passes clientId through to parsed output', () => {
  const result = CreateTaskSchema.safeParse({
    title: 'Call client',
    clientId: 'client-abc-123',
  })
  assert.ok(result.success)
  assert.equal(result.data.clientId, 'client-abc-123')
})

test('CreateTaskSchema accepts null clientId', () => {
  const result = CreateTaskSchema.safeParse({ title: 'Task', clientId: null })
  assert.ok(result.success)
  assert.equal(result.data.clientId, null)
})

test('CreateTaskSchema accepts missing clientId (omitted)', () => {
  const result = CreateTaskSchema.safeParse({ title: 'Task without client' })
  assert.ok(result.success)
  assert.equal(result.data.clientId, undefined)
})

test('CreateTaskSchema does not strip clientId when present alongside dealId', () => {
  const result = CreateTaskSchema.safeParse({
    title: 'Dual-linked task',
    clientId: 'client-abc',
    dealId: 'deal-xyz',
  })
  assert.ok(result.success)
  assert.equal(result.data.clientId, 'client-abc')
  assert.equal(result.data.dealId, 'deal-xyz')
})

test('CreateTaskSchema preserves existing fields when clientId added', () => {
  const result = CreateTaskSchema.safeParse({
    title: 'Full task',
    description: 'Some notes',
    priority: 'high',
    dueAt: '2026-06-01T09:00:00',
    dealId: null,
    clientId: 'client-1',
  })
  assert.ok(result.success)
  assert.equal(result.data.title, 'Full task')
  assert.equal(result.data.priority, 'high')
  assert.equal(result.data.clientId, 'client-1')
})

// ── 9. UpdateTaskSchema contract (ARCH-REFACTOR-1G.2) ────────────────────────

test('UpdateTaskSchema accepts partial update (only status)', () => {
  const result = UpdateTaskSchema.safeParse({ status: 'done' })
  assert.ok(result.success)
  assert.equal(result.data.status, 'done')
})

test('UpdateTaskSchema accepts partial update (only title)', () => {
  const result = UpdateTaskSchema.safeParse({ title: 'Renamed task' })
  assert.ok(result.success)
  assert.equal(result.data.title, 'Renamed task')
})

test('UpdateTaskSchema accepts partial update (priority + dueAt)', () => {
  const result = UpdateTaskSchema.safeParse({ priority: 'high', dueAt: '2026-06-15T10:00:00' })
  assert.ok(result.success)
  assert.equal(result.data.priority, 'high')
  assert.equal(result.data.dueAt, '2026-06-15T10:00:00')
})

test('UpdateTaskSchema accepts every status enum value', () => {
  for (const status of ['open', 'in_progress', 'done', 'cancelled'] as const) {
    const result = UpdateTaskSchema.safeParse({ status })
    assert.ok(result.success, `status=${status} rejected`)
    assert.equal(result.data.status, status)
  }
})

test('UpdateTaskSchema accepts null description / dueAt (clearing fields)', () => {
  const result = UpdateTaskSchema.safeParse({ description: null, dueAt: null })
  assert.ok(result.success)
  assert.equal(result.data.description, null)
  assert.equal(result.data.dueAt, null)
})

test('UpdateTaskSchema rejects unknown status', () => {
  const result = UpdateTaskSchema.safeParse({ status: 'pending' })
  assert.equal(result.success, false)
})

test('UpdateTaskSchema rejects empty title', () => {
  const result = UpdateTaskSchema.safeParse({ title: '' })
  assert.equal(result.success, false)
})

test('UpdateTaskSchema silently strips unknown fields (Zod default behavior)', () => {
  // P0-1 lesson reminder. UpdateTaskSchema is a flat z.object — unknown fields
  // dropped. If a future TaskQuickView edit form adds `reminderAt` etc., the
  // backend schema must explicitly include it.
  const result = UpdateTaskSchema.safeParse({
    status: 'in_progress',
    reminderAt: '2026-06-02T08:00:00',
    extraDebugField: true,
  })
  assert.ok(result.success)
  assert.equal((result.data as Record<string, unknown>).reminderAt, undefined)
  assert.equal((result.data as Record<string, unknown>).extraDebugField, undefined)
})
