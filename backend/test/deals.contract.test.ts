import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CreateDealSchema, UpdateDealSchema } from '../src/validators/schemas'

// ─────────────────────────────────────────────────────────────────────────────
// Deals API contract regression tests (ARCH-REFACTOR-1G.2)
//
// Why these exist: codify the P0-1 silent-strip lesson. Zod's `.object({})`
// silently strips unknown fields. If a future agent adds a new field on the
// frontend CreateDealModal payload without adding it to `CreateDealSchema`,
// the field will be dropped before reaching the service layer — the frontend
// build passes, the API returns 200, but Prisma never sees the data. These
// tests pin the schema to the exact field set that frontend currently sends.
//
// Schema location: backend/src/validators/schemas.ts → `CreateDealSchema`
// Frontend source: frontend/src/features/deals/components/CreateDealModal.tsx
// ─────────────────────────────────────────────────────────────────────────────

// Realistic payload that mirrors what CreateDealModal sends today. Keep this
// in sync with the frontend `DealFormData` shape.
function fullPurchasePayload() {
  return {
    title: 'Покупка 2-комнатной для семьи Кузнецовых',
    dealType: 'purchase' as const,
    clientId: 'client-abc-123',
    propertyId: 'property-xyz-456',
    amount: 25_000_000,
    commissionPercent: 3,
    status: 'inquiry',
    pipelineStage: 'inquiry',
    probability: 25,
    expectedCloseDate: '2026-09-30',
    notes: 'Хочет ремонт, до 100м, метро рядом',
    rentDetails: {},
  }
}

function fullRentPayload() {
  return {
    title: 'Аренда · Иван Иванов',
    dealType: 'rent' as const,
    clientId: 'client-rent-1',
    propertyId: 'property-rent-1',
    amount: 85_000,
    commissionPercent: 50,
    status: 'new_lead',
    pipelineStage: 'new_lead',
    probability: 25,
    expectedCloseDate: '2026-07-01',
    notes: null,
    rentDetails: {
      leaseTerm: '11 месяцев',
      deposit: '85 000 ₽',
      residents: '2 взрослых',
      pets: 'кот',
      children: '1 ребёнок',
      tenantDecision: 'new',
      moveInDate: '2026-07-01',
    },
  }
}

// ── 1. All 12 CreateDealSchema fields pass through ──────────────────────────

test('CreateDealSchema accepts all 12 fields from CreateDealModal', () => {
  const result = CreateDealSchema.safeParse(fullPurchasePayload())
  assert.ok(result.success, `parse failed: ${JSON.stringify(!result.success && result.error.issues)}`)
  assert.equal(result.data.title, 'Покупка 2-комнатной для семьи Кузнецовых')
  assert.equal(result.data.dealType, 'purchase')
  assert.equal(result.data.clientId, 'client-abc-123')
  assert.equal(result.data.propertyId, 'property-xyz-456')
  assert.equal(result.data.amount, 25_000_000)
  assert.equal(result.data.commissionPercent, 3)
  assert.equal(result.data.status, 'inquiry')
  assert.equal(result.data.pipelineStage, 'inquiry')
  assert.equal(result.data.probability, 25)
  assert.equal(result.data.expectedCloseDate, '2026-09-30')
  assert.equal(result.data.notes, 'Хочет ремонт, до 100м, метро рядом')
  assert.deepEqual(result.data.rentDetails, {})
})

test('CreateDealSchema accepts null title (rent deals can have null title)', () => {
  const payload = { ...fullPurchasePayload(), title: null }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.title, null)
})

test('CreateDealSchema accepts null commissionPercent', () => {
  const payload = { ...fullPurchasePayload(), commissionPercent: null }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.commissionPercent, null)
})

test('CreateDealSchema accepts null propertyId (deal without property)', () => {
  const payload = { ...fullPurchasePayload(), propertyId: null }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.propertyId, null)
})

test('CreateDealSchema accepts null expectedCloseDate', () => {
  const payload = { ...fullPurchasePayload(), expectedCloseDate: null }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.expectedCloseDate, null)
})

// ── 2. rentDetails passthrough (record<string, unknown>) ─────────────────────

test('CreateDealSchema preserves entire rentDetails object verbatim', () => {
  const result = CreateDealSchema.safeParse(fullRentPayload())
  assert.ok(result.success, `parse failed: ${JSON.stringify(!result.success && result.error.issues)}`)
  assert.deepEqual(result.data.rentDetails, {
    leaseTerm: '11 месяцев',
    deposit: '85 000 ₽',
    residents: '2 взрослых',
    pets: 'кот',
    children: '1 ребёнок',
    tenantDecision: 'new',
    moveInDate: '2026-07-01',
  })
})

test('CreateDealSchema accepts empty rentDetails {}', () => {
  const payload = { ...fullPurchasePayload(), rentDetails: {} }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.deepEqual(result.data.rentDetails, {})
})

test('CreateDealSchema treats missing rentDetails as undefined', () => {
  const payload = fullPurchasePayload()
  delete (payload as { rentDetails?: unknown }).rentDetails
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.rentDetails, undefined)
})

// ── 3. All 4 dealType values accepted ────────────────────────────────────────

test('CreateDealSchema accepts every dealType enum value', () => {
  for (const dealType of ['purchase', 'sale', 'rent', 'commercial'] as const) {
    const result = CreateDealSchema.safeParse({ ...fullPurchasePayload(), dealType })
    assert.ok(result.success, `dealType=${dealType} rejected`)
    assert.equal(result.data.dealType, dealType)
  }
})

// ── 4. Validation guards still active ────────────────────────────────────────

test('CreateDealSchema rejects negative amount', () => {
  const result = CreateDealSchema.safeParse({ ...fullPurchasePayload(), amount: -1 })
  assert.equal(result.success, false)
})

test('CreateDealSchema rejects commissionPercent > 100', () => {
  const result = CreateDealSchema.safeParse({ ...fullPurchasePayload(), commissionPercent: 101 })
  assert.equal(result.success, false)
})

test('CreateDealSchema rejects unknown dealType', () => {
  const result = CreateDealSchema.safeParse({ ...fullPurchasePayload(), dealType: 'unknown' })
  assert.equal(result.success, false)
})

// ── 5. UpdateDealSchema (partial of Create) ─────────────────────────────────

test('UpdateDealSchema accepts partial update (only pipelineStage)', () => {
  const result = UpdateDealSchema.safeParse({ pipelineStage: 'viewing' })
  assert.ok(result.success)
  assert.equal(result.data.pipelineStage, 'viewing')
})

test('UpdateDealSchema accepts partial update (only commissionPercent)', () => {
  const result = UpdateDealSchema.safeParse({ commissionPercent: 5 })
  assert.ok(result.success)
  assert.equal(result.data.commissionPercent, 5)
})

test('UpdateDealSchema accepts empty object (no-op update)', () => {
  // Partial schema doesn't require any field; service layer handles emptiness.
  const result = UpdateDealSchema.safeParse({})
  assert.ok(result.success)
})

// ── 6. Silent-strip documentation: unknown fields are dropped ───────────────

test('CreateDealSchema silently strips unknown fields (Zod default behavior)', () => {
  // This is the P0-1 lesson. If a future agent adds `monthlyBudget` to the
  // frontend payload but forgets to add it to CreateDealSchema, Zod will
  // silently drop it. The test below is a `documentation-via-test` of that
  // behavior so reviewers know exactly what happens.
  const payload = {
    ...fullPurchasePayload(),
    monthlyBudgetFromUI: 95_000,
    extraFieldFromUI: 'this will disappear',
  }
  const result = CreateDealSchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal((result.data as Record<string, unknown>).monthlyBudgetFromUI, undefined)
  assert.equal((result.data as Record<string, unknown>).extraFieldFromUI, undefined)
})
