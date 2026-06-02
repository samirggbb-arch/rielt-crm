import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Properties route/service ownership + response-mapper contract tests
// (ARCH-REFACTOR-1G.4 — replicates the 1G.3 Deals pattern for Properties.)
//
// Properties follow the same single-gate pattern as Deals: `fetchProperty`
// uses `where: { id, userId }` and is called by every mutation. The mapper
// also computes a `thumbnail` shortcut from `photos[0]` — frontend depends
// on this for grid card preview.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

// ── 1. Routes mount authMiddleware ──────────────────────────────────────────

test('properties.routes.ts mounts authMiddleware at the router level', () => {
  const src = readSource('src/routes/properties.routes.ts')
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(src),
    'must import authMiddleware',
  )
  assert.ok(
    /router\.use\(authMiddleware\)/.test(src),
    'router.use(authMiddleware) must protect every properties endpoint',
  )
})

test('properties.routes.ts exposes all 7 expected endpoints', () => {
  const src = readSource('src/routes/properties.routes.ts')
  const expected = [
    /router\.get\(\s*['"]\/['"]\s*,/,
    /router\.post\(\s*['"]\/['"]\s*,/,
    /router\.post\(\s*['"]\/import['"]\s*,/,
    /router\.get\(\s*['"]\/:id['"]\s*,/,
    /router\.put\(\s*['"]\/:id['"]\s*,/,
    /router\.delete\(\s*['"]\/:id['"]\s*,/,
    /router\.delete\(\s*['"]\/:id\/photos\/:photoId['"]\s*,/,
  ]
  for (const re of expected) {
    assert.ok(re.test(src), `missing route definition: ${re}`)
  }
})

// ── 2. Service-layer ownership (fetchProperty gate) ────────────────────────

test('properties.service.ts fetchProperty filters by both id AND userId (ownership gate)', () => {
  const src = readSource('src/services/properties.service.ts')
  assert.ok(
    /async function fetchProperty\([^)]*\)[\s\S]{0,200}prisma\.property\.findFirst\(\s*\{\s*where:\s*\{[^}]*\bid\b[^}]*\buserId\b/.test(src) ||
    /async function fetchProperty\([^)]*\)[\s\S]{0,200}prisma\.property\.findFirst\(\s*\{\s*where:\s*\{[^}]*\buserId\b[^}]*\bid\b/.test(src),
    'fetchProperty must use where: { id, userId } — both keys required',
  )
})

test('properties.service.ts fetchProperty throws NOT_FOUND when missing/not owned', () => {
  const src = readSource('src/services/properties.service.ts')
  assert.ok(
    /if\s*\(!p\)\s*throw new Error\(['"]NOT_FOUND['"]\)/.test(src) ||
    /if\s*\(!property\)\s*throw new Error\(['"]NOT_FOUND['"]\)/.test(src),
    'fetchProperty must throw NOT_FOUND when prisma returns null',
  )
})

test('properties.service.ts listProperties filters by userId', () => {
  const src = readSource('src/services/properties.service.ts')
  assert.ok(
    /export async function listProperties[\s\S]*?where:\s*Record<string,\s*unknown>\s*=\s*\{\s*userId\s*\}/.test(src),
    'listProperties must seed where with { userId } before adding optional filters',
  )
})

test('properties.service.ts createProperty attaches userId on the new row', () => {
  const src = readSource('src/services/properties.service.ts')
  const createBlock = src.match(/export async function createProperty[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.property\.create\(\s*\{\s*data:\s*\{[\s\S]*?\buserId\b/.test(createBlock),
    'createProperty must set userId on the new row',
  )
})

test('properties.service.ts every mutation gates on fetchProperty(id, userId) first', () => {
  const src = readSource('src/services/properties.service.ts')
  const mutations = ['updateProperty', 'deleteProperty', 'deletePhoto']
  for (const fn of mutations) {
    const re = new RegExp(`export async function ${fn}\\([\\s\\S]*?await fetchProperty\\(`)
    assert.ok(re.test(src), `${fn} must call fetchProperty(...) before mutating — ownership gate`)
  }
})

test('properties.service.ts deletePhoto restricts deletion to the photo + propertyId pair', () => {
  const src = readSource('src/services/properties.service.ts')
  const deletePhotoBlock = src.match(/export async function deletePhoto[\s\S]*?(?=\nexport |\n$)/)?.[0] ?? ''
  assert.ok(
    /prisma\.propertyPhoto\.deleteMany\(\s*\{\s*where:\s*\{[^}]*\bid:\s*photoId\b[^}]*\bpropertyId\b/.test(deletePhotoBlock),
    'deletePhoto must restrict by both photoId AND propertyId to prevent cross-property photo deletion',
  )
})

// ── 3. Controller passes req.userId! to every service call ──────────────────

test('properties.controller.ts passes req.userId! to every propertiesService call (no bypass)', () => {
  const src = readSource('src/controllers/properties.controller.ts')
  const serviceCalls = src.match(/propertiesService\.\w+\([^)]*\)/g) ?? []
  assert.ok(serviceCalls.length > 0, 'controller must call propertiesService')
  for (const call of serviceCalls) {
    // getImportStub() takes no args; everything else must include req.userId!
    if (call.includes('getImportStub')) continue
    assert.ok(
      call.includes('req.userId!'),
      `service call ${call} must include req.userId! — no ownership bypass`,
    )
  }
})

test('properties.controller.ts update/remove map NOT_FOUND → HTTP 404', () => {
  const src = readSource('src/controllers/properties.controller.ts')
  for (const fn of ['update', 'remove']) {
    const re = new RegExp(
      `export async function ${fn}[\\s\\S]*?err\\.message === ['"]NOT_FOUND['"][\\s\\S]*?res\\.status\\(404\\)`,
    )
    assert.ok(re.test(src), `${fn} must map NOT_FOUND → 404`)
  }
})

test('properties.controller.ts getOne returns 404 on any service error (existing behavior)', () => {
  const src = readSource('src/controllers/properties.controller.ts')
  const getOneBlock = src.match(/export async function getOne[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /res\.status\(404\)/.test(getOneBlock),
    'getOne must respond with 404 on error',
  )
})

// ── 4. Response mapper (mapProperty) ────────────────────────────────────────

const EXPECTED_PROPERTY_FIELDS = [
  'id', 'userId', 'address', 'listingCategory', 'propertyType',
  'price', 'area', 'bedrooms', 'bathrooms', 'description',
  'status', 'createdAt', 'updatedAt', 'photos', 'thumbnail',
] as const

test('properties.service.ts mapProperty exposes all 15 frontend-expected fields', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapBlock = src.match(/function mapProperty\([\s\S]*?(?=\nasync function )/)?.[0] ?? ''
  assert.ok(mapBlock.length > 0, 'mapProperty not found')
  for (const field of EXPECTED_PROPERTY_FIELDS) {
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapBlock), `mapProperty must include "${field}" — frontend depends on it`)
  }
})

test('properties.service.ts mapProperty derives thumbnail from photos[0]?.publicUrl', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapBlock = src.match(/function mapProperty\([\s\S]*?(?=\nasync function )/)?.[0] ?? ''
  assert.ok(
    /thumbnail:\s*photos\[0\]\?\.publicUrl\s*\?\?\s*null/.test(mapBlock),
    'mapProperty must derive thumbnail from photos[0]?.publicUrl ?? null',
  )
})

test('properties.service.ts mapProperty maps DB column "rooms" to frontend "bedrooms"', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapBlock = src.match(/function mapProperty\([\s\S]*?(?=\nasync function )/)?.[0] ?? ''
  assert.ok(
    /bedrooms:\s*row\.rooms/.test(mapBlock),
    'mapProperty must expose row.rooms as bedrooms (frontend column name)',
  )
})

test('properties.service.ts mapProperty maps DB column "type" to frontend "propertyType"', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapBlock = src.match(/function mapProperty\([\s\S]*?(?=\nasync function )/)?.[0] ?? ''
  assert.ok(
    /propertyType:\s*row\.type/.test(mapBlock),
    'mapProperty must expose row.type as propertyType (frontend column name)',
  )
})

test('properties.service.ts mapProperty defaults price to 0 when DB value is null', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapBlock = src.match(/function mapProperty\([\s\S]*?(?=\nasync function )/)?.[0] ?? ''
  assert.ok(
    /price:\s*row\.price\s*\?\?\s*0/.test(mapBlock),
    'mapProperty must default price to 0 when DB value is null (frontend never receives null price)',
  )
})

test('properties.service.ts mapPhoto exposes id/storagePath/publicUrl', () => {
  const src = readSource('src/services/properties.service.ts')
  const mapPhotoBlock = src.match(/function mapPhoto\([\s\S]*?(?=\nfunction )/)?.[0] ?? ''
  for (const field of ['id', 'storagePath', 'publicUrl']) {
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapPhotoBlock), `mapPhoto must include "${field}"`)
  }
})

// ── 5. updateProperty photo rebuild safety ─────────────────────────────────

test('properties.service.ts updateProperty wraps photo rebuild in transaction (atomicity)', () => {
  const src = readSource('src/services/properties.service.ts')
  const updateBlock = src.match(/export async function updateProperty[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  // Photo rebuild does deleteMany + createMany; must be atomic — otherwise
  // a failure between delete and create would leave the property photoless.
  assert.ok(
    /prisma\.\$transaction\(\s*async\s*\(\s*tx\s*\)\s*=>/.test(updateBlock),
    'updateProperty photo rebuild must run inside prisma.$transaction for atomicity',
  )
  assert.ok(
    /tx\.propertyPhoto\.deleteMany\(\s*\{\s*where:\s*\{\s*propertyId:\s*id\s*\}/.test(updateBlock),
    'photo rebuild must deleteMany by propertyId inside the transaction',
  )
})
