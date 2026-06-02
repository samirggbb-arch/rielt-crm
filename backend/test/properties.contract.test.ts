import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CreatePropertySchema, UpdatePropertySchema } from '../src/validators/schemas'

// ─────────────────────────────────────────────────────────────────────────────
// Properties API contract regression tests (ARCH-REFACTOR-1G.2)
//
// The photos array is the most fragile field on this endpoint: each entry is
// `{storagePath, publicUrl?}` and a future schema change could silently strip
// `storagePath` (breaking image references) or `publicUrl` (breaking thumbnails)
// without any frontend build error.
//
// Schema location: backend/src/validators/schemas.ts → `CreatePropertySchema`
// Frontend source: frontend/src/features/properties/components/CreatePropertyModal.tsx
// ─────────────────────────────────────────────────────────────────────────────

function fullResidentialPayload() {
  return {
    address: 'Москва, ул. Арбат, 12, кв. 47',
    propertyType: 'apartment' as const,
    listingCategory: 'residential' as const,
    price: 18_500_000,
    area: 68,
    bedrooms: 2,
    bathrooms: 1,
    description: 'Светлая квартира с ремонтом, метро рядом.',
    status: 'active' as const,
    photos: [
      { storagePath: 'uploads/2026/06/abc-1.jpg', publicUrl: 'https://cdn.comisio.ru/uploads/2026/06/abc-1.jpg' },
      { storagePath: 'uploads/2026/06/abc-2.jpg', publicUrl: 'https://cdn.comisio.ru/uploads/2026/06/abc-2.jpg' },
    ],
  }
}

function fullCommercialPayload() {
  return {
    address: 'Москва, БЦ Москва-Сити, 18 этаж',
    propertyType: 'commercial' as const,
    listingCategory: 'commercial' as const,
    price: 95_000_000,
    area: 280,
    bedrooms: null,
    bathrooms: 2,
    description: 'Офис с видом на реку.',
    status: 'active' as const,
    photos: [] as Array<{ storagePath: string; publicUrl?: string }>,
  }
}

// ── 1. All 10 CreatePropertySchema fields pass through ─────────────────────

test('CreatePropertySchema accepts all 10 fields from CreatePropertyModal', () => {
  const result = CreatePropertySchema.safeParse(fullResidentialPayload())
  assert.ok(result.success, `parse failed: ${JSON.stringify(!result.success && result.error.issues)}`)
  assert.equal(result.data.address, 'Москва, ул. Арбат, 12, кв. 47')
  assert.equal(result.data.propertyType, 'apartment')
  assert.equal(result.data.listingCategory, 'residential')
  assert.equal(result.data.price, 18_500_000)
  assert.equal(result.data.area, 68)
  assert.equal(result.data.bedrooms, 2)
  assert.equal(result.data.bathrooms, 1)
  assert.equal(result.data.description, 'Светлая квартира с ремонтом, метро рядом.')
  assert.equal(result.data.status, 'active')
  assert.equal(result.data.photos?.length, 2)
})

// ── 2. Photos array passthrough (high-risk field) ──────────────────────────

test('CreatePropertySchema preserves photo entries with both storagePath and publicUrl', () => {
  const result = CreatePropertySchema.safeParse(fullResidentialPayload())
  assert.ok(result.success)
  assert.deepEqual(result.data.photos, [
    { storagePath: 'uploads/2026/06/abc-1.jpg', publicUrl: 'https://cdn.comisio.ru/uploads/2026/06/abc-1.jpg' },
    { storagePath: 'uploads/2026/06/abc-2.jpg', publicUrl: 'https://cdn.comisio.ru/uploads/2026/06/abc-2.jpg' },
  ])
})

test('CreatePropertySchema accepts photo entry with only storagePath (publicUrl optional)', () => {
  const payload = {
    ...fullResidentialPayload(),
    photos: [{ storagePath: 'uploads/2026/06/only-path.jpg' }],
  }
  const result = CreatePropertySchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.photos?.[0]?.storagePath, 'uploads/2026/06/only-path.jpg')
  assert.equal(result.data.photos?.[0]?.publicUrl, undefined)
})

test('CreatePropertySchema rejects photo entry missing storagePath', () => {
  // storagePath is the required key — losing it would break image references.
  const payload = {
    ...fullResidentialPayload(),
    photos: [{ publicUrl: 'https://cdn.comisio.ru/orphan.jpg' }],
  }
  const result = CreatePropertySchema.safeParse(payload)
  assert.equal(result.success, false)
})

test('CreatePropertySchema accepts empty photos array', () => {
  const result = CreatePropertySchema.safeParse(fullCommercialPayload())
  assert.ok(result.success)
  assert.deepEqual(result.data.photos, [])
})

test('CreatePropertySchema accepts missing photos (omitted)', () => {
  const payload = fullResidentialPayload()
  delete (payload as { photos?: unknown }).photos
  const result = CreatePropertySchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.photos, undefined)
})

// ── 3. All 4 propertyType + 3 listingCategory + 5 status enum values ───────

test('CreatePropertySchema accepts every propertyType enum value', () => {
  for (const propertyType of ['apartment', 'house', 'commercial', 'land'] as const) {
    const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), propertyType })
    assert.ok(result.success, `propertyType=${propertyType} rejected`)
    assert.equal(result.data.propertyType, propertyType)
  }
})

test('CreatePropertySchema accepts every listingCategory enum value', () => {
  for (const listingCategory of ['residential', 'rent', 'commercial'] as const) {
    const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), listingCategory })
    assert.ok(result.success, `listingCategory=${listingCategory} rejected`)
    assert.equal(result.data.listingCategory, listingCategory)
  }
})

test('CreatePropertySchema accepts every status enum value', () => {
  for (const status of ['draft', 'active', 'reserved', 'sold', 'archived'] as const) {
    const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), status })
    assert.ok(result.success, `status=${status} rejected`)
    assert.equal(result.data.status, status)
  }
})

// ── 4. Optional numeric fields accept null (parseNumberInput → null path) ──

test('CreatePropertySchema accepts null area / bedrooms / bathrooms', () => {
  const payload = { ...fullResidentialPayload(), area: null, bedrooms: null, bathrooms: null }
  const result = CreatePropertySchema.safeParse(payload)
  assert.ok(result.success)
  assert.equal(result.data.area, null)
  assert.equal(result.data.bedrooms, null)
  assert.equal(result.data.bathrooms, null)
})

// ── 5. Validation guards still active ──────────────────────────────────────

test('CreatePropertySchema rejects negative price', () => {
  const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), price: -1 })
  assert.equal(result.success, false)
})

test('CreatePropertySchema rejects empty address', () => {
  const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), address: '' })
  assert.equal(result.success, false)
})

test('CreatePropertySchema rejects non-integer bedrooms', () => {
  const result = CreatePropertySchema.safeParse({ ...fullResidentialPayload(), bedrooms: 2.5 })
  assert.equal(result.success, false)
})

// ── 6. UpdatePropertySchema (partial of Create) ────────────────────────────

test('UpdatePropertySchema accepts partial update (only price)', () => {
  const result = UpdatePropertySchema.safeParse({ price: 19_900_000 })
  assert.ok(result.success)
  assert.equal(result.data.price, 19_900_000)
})

test('UpdatePropertySchema accepts partial update (only status)', () => {
  const result = UpdatePropertySchema.safeParse({ status: 'sold' })
  assert.ok(result.success)
  assert.equal(result.data.status, 'sold')
})

test('UpdatePropertySchema accepts partial update with photos only', () => {
  const result = UpdatePropertySchema.safeParse({
    photos: [{ storagePath: 'uploads/new.jpg', publicUrl: 'https://cdn/new.jpg' }],
  })
  assert.ok(result.success)
  assert.equal(result.data.photos?.length, 1)
})
