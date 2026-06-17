import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  validateCreatePropertyBody,
  validateUpdatePropertyBody,
  validateListQuery,
} from '../src/validators/properties.validator'

// PROPERTY-LISTING-CATEGORY-PERSISTENCE-1 — the controller validates create/update via
// these functions (NOT the Zod schemas), so they are the live persistence contract.
// Category must round-trip on create, be CHANGEABLE on update, and NEVER be silently
// wiped to 'residential' when the client omits it or sends an empty value.

const fullCreateBody = (over: Record<string, unknown> = {}) => ({
  address: 'ул. Чистопольская, 5',
  listingCategory: 'rent',
  propertyType: 'apartment',
  price: 35000,
  status: 'active',
  photos: [],
  ...over,
})

// ── Create persists the EXACT category ────────────────────────────────────────

test('create persists the exact listingCategory sent (rent / commercial / residential)', () => {
  for (const c of ['residential', 'rent', 'commercial'] as const) {
    const out = validateCreatePropertyBody(fullCreateBody({ listingCategory: c }))
    assert.equal(out.listingCategory, c, `create lost category ${c}`)
  }
})

test('create defaults a MISSING category to residential (new record needs a value)', () => {
  const out = validateCreatePropertyBody(fullCreateBody({ listingCategory: undefined }))
  assert.equal(out.listingCategory, 'residential')
})

test('create rejects an invalid category', () => {
  assert.throws(() => validateCreatePropertyBody(fullCreateBody({ listingCategory: 'penthouse' })), /LISTING_CATEGORY_INVALID/)
})

// ── Update must NOT lose a persisted category ─────────────────────────────────

test('update OMITTING listingCategory does not touch it (preserved server-side)', () => {
  const out = validateUpdatePropertyBody({ address: 'новый адрес', propertyType: 'house' })
  assert.ok(!('listingCategory' in out), 'omitted category must not appear in the update payload')
})

test('update with an EMPTY listingCategory ("") is a no-op — never silently resets to residential', () => {
  // Regression: previously requireListingCategory('') returned 'residential', so an edit
  // that carried an empty category would WIPE a saved rent/commercial. Must not happen.
  const out = validateUpdatePropertyBody({ price: 40000, listingCategory: '' })
  assert.ok(!('listingCategory' in out), 'empty category must NOT overwrite the persisted one')
})

test('update with a NULL listingCategory is a no-op (preserved)', () => {
  const out = validateUpdatePropertyBody({ price: 40000, listingCategory: null })
  assert.ok(!('listingCategory' in out), 'null category must NOT overwrite the persisted one')
})

test('update CAN intentionally change the category to another valid value', () => {
  const out = validateUpdatePropertyBody({ listingCategory: 'commercial' })
  assert.equal(out.listingCategory, 'commercial')
})

test('update still rejects an invalid non-empty category', () => {
  assert.throws(() => validateUpdatePropertyBody({ listingCategory: 'villa' }), /LISTING_CATEGORY_INVALID/)
})

// ── List filtering honours the persisted category (distinct pools) ────────────

test('list query carries each listingCategory through for backend filtering', () => {
  for (const c of ['residential', 'rent', 'commercial'] as const) {
    assert.equal(validateListQuery({ listingCategory: c }).listingCategory, c)
  }
})

test('list query rejects an invalid listingCategory', () => {
  assert.throws(() => validateListQuery({ listingCategory: 'studio' }), /LISTING_CATEGORY_INVALID/)
})
