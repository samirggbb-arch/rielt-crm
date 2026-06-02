import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CreateClientSchema, UpdateClientSchema } from '../src/validators/schemas'

// ─────────────────────────────────────────────────────────────────────────────
// Clients API contract regression tests (ARCH-REFACTOR-1G.2)
//
// `CreateClientSchema` is the source of truth for what the create-client form
// can send. If a future agent adds a field on the frontend (e.g. `source`,
// `referredBy`, `monthlyBudget`) and forgets the schema, Zod silently drops
// it — frontend build passes, API returns 200, but Prisma never sees it.
//
// Schema location: backend/src/validators/schemas.ts → `CreateClientSchema`
// Frontend source: ClientNewPage / ClientEditPage / Telegram /lead intake
// ─────────────────────────────────────────────────────────────────────────────

function fullClientPayload() {
  return {
    fullName: 'Иван Петров',
    phone: '+79001234567',
    email: 'ivan.petrov@example.com',
    status: 'Hot' as const,
    budget: 25_000_000,
    notes: 'Хочет 2-комнатную, метро ЦАО, бюджет до 25 млн.',
  }
}

// ── 1. All 6 CreateClientSchema fields pass through ────────────────────────

test('CreateClientSchema accepts all 6 fields from client forms', () => {
  const result = CreateClientSchema.safeParse(fullClientPayload())
  assert.ok(result.success, `parse failed: ${JSON.stringify(!result.success && result.error.issues)}`)
  assert.equal(result.data.fullName, 'Иван Петров')
  assert.equal(result.data.phone, '+79001234567')
  assert.equal(result.data.email, 'ivan.petrov@example.com')
  assert.equal(result.data.status, 'Hot')
  assert.equal(result.data.budget, 25_000_000)
  assert.equal(result.data.notes, 'Хочет 2-комнатную, метро ЦАО, бюджет до 25 млн.')
})

test('CreateClientSchema accepts null budget (no budget set)', () => {
  const payload = { ...fullClientPayload(), budget: null }
  const result = CreateClientSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.budget, null)
})

test('CreateClientSchema accepts null notes', () => {
  const payload = { ...fullClientPayload(), notes: null }
  const result = CreateClientSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.notes, null)
})

test('CreateClientSchema accepts missing budget (omitted)', () => {
  const payload = fullClientPayload()
  delete (payload as { budget?: unknown }).budget
  const result = CreateClientSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.budget, undefined)
})

// ── 2. All 4 status enum values accepted ───────────────────────────────────

test('CreateClientSchema accepts every status enum value', () => {
  for (const status of ['Hot', 'Warm', 'Cold', 'Closed'] as const) {
    const result = CreateClientSchema.safeParse({ ...fullClientPayload(), status })
    assert.ok(result.success, `status=${status} rejected`)
    assert.equal(result.data.status, status)
  }
})

// ── 3. Validation guards still active ──────────────────────────────────────

test('CreateClientSchema rejects fullName shorter than 2 chars', () => {
  const result = CreateClientSchema.safeParse({ ...fullClientPayload(), fullName: 'И' })
  assert.equal(result.success, false)
})

test('CreateClientSchema rejects invalid email format', () => {
  const result = CreateClientSchema.safeParse({ ...fullClientPayload(), email: 'not-an-email' })
  assert.equal(result.success, false)
})

test('CreateClientSchema rejects negative budget', () => {
  const result = CreateClientSchema.safeParse({ ...fullClientPayload(), budget: -1 })
  assert.equal(result.success, false)
})

test('CreateClientSchema rejects unknown status', () => {
  const result = CreateClientSchema.safeParse({ ...fullClientPayload(), status: 'Frozen' })
  assert.equal(result.success, false)
})

// ── 4. UpdateClientSchema (partial + non-empty refinement) ─────────────────

test('UpdateClientSchema accepts partial update (only status)', () => {
  const result = UpdateClientSchema.safeParse({ status: 'Warm' })
  assert.ok(result.success)
  assert.equal(result.data.status, 'Warm')
})

test('UpdateClientSchema accepts partial update (only notes)', () => {
  const result = UpdateClientSchema.safeParse({ notes: 'Перезвонить завтра' })
  assert.ok(result.success)
  assert.equal(result.data.notes, 'Перезвонить завтра')
})

test('UpdateClientSchema rejects empty object (refinement: "Нет данных для обновления")', () => {
  const result = UpdateClientSchema.safeParse({})
  assert.equal(result.success, false)
})

// ── 5. Silent-strip documentation: unknown fields are dropped ──────────────

test('CreateClientSchema silently strips unknown fields (Zod default behavior)', () => {
  // P0-1 lesson: if a future frontend adds `source: "telegram"` or
  // `monthlyBudget` to the create-client payload without extending
  // CreateClientSchema, the field will be silently dropped. This test
  // documents the behavior so reviewers know to verify both layers.
  const payload = {
    ...fullClientPayload(),
    source: 'telegram',
    monthlyBudget: 95_000,
    referredBy: 'client-abc-456',
  }
  const result = CreateClientSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal((result.data as Record<string, unknown>).source, undefined)
  assert.equal((result.data as Record<string, unknown>).monthlyBudget, undefined)
  assert.equal((result.data as Record<string, unknown>).referredBy, undefined)
})
