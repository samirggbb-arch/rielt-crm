import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import {
  validateCreatePropertyBody,
  validateUpdatePropertyBody,
} from '../src/validators/properties.validator'

// PROPERTY-CREATE-EDIT-FLOW-AUDIT-1 — bathrooms was accepted by validation but silently
// dropped (no DB column → mapProperty always returned null). It is now an additive,
// nullable column persisted on create AND update, and read back in detail/list.

const BACKEND = path.join(__dirname, '..')
const read = (rel: string) => fs.readFileSync(path.join(BACKEND, rel), 'utf8')

const createBody = (over: Record<string, unknown> = {}) => ({
  address: 'ул. Чистопольская, 5',
  listingCategory: 'rent',
  propertyType: 'apartment',
  price: 35000,
  bedrooms: 2,
  bathrooms: 1,
  status: 'active',
  photos: [],
  ...over,
})

// ── Validator carries bathrooms through (the live contract) ───────────────────

test('create validates and carries bathrooms through', () => {
  assert.equal(validateCreatePropertyBody(createBody({ bathrooms: 2 })).bathrooms, 2)
})

test('create treats a missing bathrooms as null (optional)', () => {
  assert.equal(validateCreatePropertyBody(createBody({ bathrooms: undefined })).bathrooms, null)
})

test('update sets bathrooms when provided', () => {
  assert.equal(validateUpdatePropertyBody({ bathrooms: 3 }).bathrooms, 3)
})

test('update OMITTING bathrooms does not touch it (preserved server-side)', () => {
  const out = validateUpdatePropertyBody({ price: 40000 })
  assert.ok(!('bathrooms' in out), 'omitted bathrooms must not appear in the update payload')
})

test('update can intentionally CLEAR bathrooms (optional-field convention, like area/bedrooms)', () => {
  // The edit form hydrates bathrooms from the saved value, so leaving it preserves it;
  // explicitly clearing sends an empty value → null, consistent with the other optional ints.
  const out = validateUpdatePropertyBody({ bathrooms: '' })
  assert.ok('bathrooms' in out && out.bathrooms === null, 'an explicit empty bathrooms clears it to null')
})

// ── Schema + service actually persist + read it (lock against regression) ─────

test('schema has an additive nullable bathrooms column + a migration', () => {
  const schema = read('prisma/schema.prisma')
  assert.ok(/^\s*bathrooms\s+Int\?/m.test(schema), 'Property.bathrooms is a nullable Int')
  const migDir = path.join(BACKEND, 'prisma/migrations')
  const hasMig = fs.readdirSync(migDir).some((d) => {
    const f = path.join(migDir, d, 'migration.sql')
    return fs.existsSync(f) && /ALTER TABLE "properties" ADD COLUMN "bathrooms"/i.test(fs.readFileSync(f, 'utf8'))
  })
  assert.ok(hasMig, 'an additive ADD COLUMN bathrooms migration exists')
})

test('service persists bathrooms on create + update and reads it back (no longer hard-null)', () => {
  const svc = read('src/services/properties.service.ts')
  assert.ok(/rooms:\s*input\.bedrooms,\s*\n\s*(\/\/[^\n]*\n\s*)?bathrooms:\s*input\.bathrooms/.test(svc), 'createProperty writes bathrooms')
  assert.ok(/if \('bathrooms' in input\) data\['bathrooms'\] = input\.bathrooms/.test(svc), 'updateProperty writes bathrooms when provided')
  assert.ok(/bathrooms:\s*row\.bathrooms/.test(svc), 'mapProperty reads the persisted bathrooms')
  assert.ok(!/bathrooms:\s*null as number/.test(svc), 'the old hard-null bathrooms mapping is gone')
})
