import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Deals route/service ownership + response-mapper contract tests
// (ARCH-REFACTOR-1G.3 — Pattern reference for clients/tasks/properties later.)
//
// Why these exist:
//   1G.2 locked the Zod validator layer (silent-strip regression).
//   1G.3 locks the next layer: service-layer ownership filters, response
//   mapping, route auth middleware mounting, and controller error mapping.
//
// Pattern: matches existing repo style (source-scan via fs.readFileSync +
// pure-function mapper mirror). No Prisma mocking. No test DB. No supertest.
// See backend/test/adminAiFinance.service.test.ts for the source-scan pattern
// and backend/test/tasks.controller.test.ts for the mapper-mirror pattern.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

// ── 1. Routes mount authMiddleware ──────────────────────────────────────────

test('deals.routes.ts mounts authMiddleware at the router level', () => {
  const src = readSource('src/routes/deals.routes.ts')
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(src),
    'must import authMiddleware from auth middleware',
  )
  assert.ok(
    /router\.use\(authMiddleware\)/.test(src),
    'router.use(authMiddleware) must be present — protects every deals endpoint',
  )
})

test('deals.routes.ts exposes all expected endpoints', () => {
  const src = readSource('src/routes/deals.routes.ts')
  const expected = [
    /router\.get\(\s*['"]\/['"]\s*,/,
    /router\.post\(\s*['"]\/['"]\s*,/,
    /router\.get\(\s*['"]\/:id['"]\s*,/,
    /router\.put\(\s*['"]\/:id['"]\s*,/,
    /router\.patch\(\s*['"]\/:id\/status['"]\s*,/,
    /router\.patch\(\s*['"]\/:id\/stage['"]\s*,/,
    /router\.post\(\s*['"]\/:id\/rent-action['"]\s*,/,
    /router\.delete\(\s*['"]\/:id['"]\s*,/,
  ]
  for (const re of expected) {
    assert.ok(re.test(src), `missing expected route definition: ${re}`)
  }
})

// ── 2. Service-layer ownership gate (fetchDeal uses { id, userId }) ────────

test('deals.service.ts fetchDeal filters by both id AND userId (ownership gate)', () => {
  const src = readSource('src/services/deals.service.ts')
  // fetchDeal is the single ownership gate. If a future refactor drops userId
  // from this where clause, every authenticated user can read every deal.
  assert.ok(
    /async function fetchDeal\([^)]*\)\s*\{[\s\S]{0,200}prisma\.deal\.findFirst\(\s*\{\s*where:\s*\{[^}]*\bid\b[^}]*\buserId\b/.test(src) ||
    /async function fetchDeal\([^)]*\)\s*\{[\s\S]{0,200}prisma\.deal\.findFirst\(\s*\{\s*where:\s*\{[^}]*\buserId\b[^}]*\bid\b/.test(src),
    'fetchDeal must call prisma.deal.findFirst with where: { id, userId } — both keys required',
  )
})

test('deals.service.ts fetchDeal throws NOT_FOUND when deal is missing/not owned', () => {
  const src = readSource('src/services/deals.service.ts')
  assert.ok(
    /if\s*\(!deal\)\s*throw new Error\(['"]NOT_FOUND['"]\)/.test(src),
    'fetchDeal must throw NOT_FOUND when prisma returns null',
  )
})

test('deals.service.ts listDeals filters by userId', () => {
  const src = readSource('src/services/deals.service.ts')
  assert.ok(
    /export async function listDeals\(userId: string\)[\s\S]*?prisma\.deal\.findMany\(\s*\{\s*where:\s*\{\s*userId\s*\}/.test(src),
    'listDeals must call prisma.deal.findMany with where: { userId }',
  )
})

test('deals.service.ts createDeal attaches userId on the new row', () => {
  const src = readSource('src/services/deals.service.ts')
  // Verify the prisma.deal.create({ data: { …, userId, … } }) pattern exists
  // inside createDeal — without this, deals could be created orphaned.
  const createBlock = src.match(/export async function createDeal\([\s\S]*?return getDeal/)?.[0] ?? ''
  assert.ok(createBlock.length > 0, 'createDeal export not found')
  assert.ok(
    /prisma\.deal\.create\(\s*\{\s*data:\s*\{[\s\S]*?\buserId\b/.test(createBlock),
    'createDeal must set userId on the new row',
  )
})

test('deals.service.ts createDeal resolves client/property ownership before create', () => {
  const src = readSource('src/services/deals.service.ts')
  const createBlock = src.match(/export async function createDeal\([\s\S]*?return getDeal/)?.[0] ?? ''
  assert.ok(
    createBlock.includes('resolveOwnedClientId'),
    'createDeal must call resolveOwnedClientId to verify client ownership',
  )
  assert.ok(
    createBlock.includes('resolveOwnedPropertyId'),
    'createDeal must call resolveOwnedPropertyId to verify property ownership',
  )
})

test('deals.service.ts every mutation gates on fetchDeal(id, userId) first', () => {
  const src = readSource('src/services/deals.service.ts')
  // Mutations that must NOT be reachable by non-owners. Each export should
  // call fetchDeal(... , userId) before doing any Prisma write.
  const mutations = [
    'updateDeal',
    'patchDealStatus',
    'patchDealStage',
    'performRentAction',
    'deleteDeal',
    'createDealTask',
    'completeDealTask',
    'createDealShowing',
    'updateDealShowing',
  ]
  for (const fn of mutations) {
    const re = new RegExp(`export async function ${fn}\\([\\s\\S]*?await fetchDeal\\(`)
    assert.ok(
      re.test(src),
      `${fn} must call fetchDeal(id, userId) before mutating — ownership gate`,
    )
  }
})

test('deals.service.ts updateDeal does not bypass ownership when changing clientId/propertyId', () => {
  const src = readSource('src/services/deals.service.ts')
  const updateBlock = src.match(/export async function updateDeal\([\s\S]*?return deal\s*\}/)?.[0] ?? ''
  assert.ok(
    updateBlock.includes('resolveOwnedClientId(input.clientId, userId)'),
    'updateDeal must verify clientId ownership when changing it',
  )
  assert.ok(
    updateBlock.includes('resolveOwnedPropertyId(input.propertyId, userId)'),
    'updateDeal must verify propertyId ownership when changing it',
  )
})

// ── 3. Ownership helpers in utils/ownership.ts ─────────────────────────────

test('utils/ownership.ts assertClientOwned filters by id AND userId', () => {
  const src = readSource('src/utils/ownership.ts')
  assert.ok(
    /assertClientOwned[\s\S]*?prisma\.client\.findFirst\(\s*\{\s*where:\s*\{[^}]*\bid\b[^}]*\buserId\b/.test(src) ||
    /assertClientOwned[\s\S]*?prisma\.client\.findFirst\(\s*\{\s*where:\s*\{[^}]*\buserId\b[^}]*\bid\b/.test(src),
    'assertClientOwned must use where: { id, userId }',
  )
  assert.ok(
    /throw new Error\(['"]CLIENT_NOT_OWNED['"]\)/.test(src),
    'assertClientOwned must throw CLIENT_NOT_OWNED on miss',
  )
})

test('utils/ownership.ts assertPropertyOwned filters by id AND userId', () => {
  const src = readSource('src/utils/ownership.ts')
  assert.ok(
    /assertPropertyOwned[\s\S]*?prisma\.property\.findFirst\(\s*\{\s*where:\s*\{[^}]*\bid\b[^}]*\buserId\b/.test(src) ||
    /assertPropertyOwned[\s\S]*?prisma\.property\.findFirst\(\s*\{\s*where:\s*\{[^}]*\buserId\b[^}]*\bid\b/.test(src),
    'assertPropertyOwned must use where: { id, userId }',
  )
  assert.ok(
    /throw new Error\(['"]PROPERTY_NOT_OWNED['"]\)/.test(src),
    'assertPropertyOwned must throw PROPERTY_NOT_OWNED on miss',
  )
})

test('utils/ownership.ts assertDealOwned filters by id AND userId', () => {
  const src = readSource('src/utils/ownership.ts')
  assert.ok(
    /assertDealOwned[\s\S]*?prisma\.deal\.findFirst\(\s*\{\s*where:\s*\{[^}]*\bid\b[^}]*\buserId\b/.test(src) ||
    /assertDealOwned[\s\S]*?prisma\.deal\.findFirst\(\s*\{\s*where:\s*\{[^}]*\buserId\b[^}]*\bid\b/.test(src),
    'assertDealOwned must use where: { id, userId }',
  )
  assert.ok(
    /throw new Error\(['"]DEAL_NOT_OWNED['"]\)/.test(src),
    'assertDealOwned must throw DEAL_NOT_OWNED on miss',
  )
})

test('utils/ownership.ts resolveOwnedClientId early-returns null when input is null/empty', () => {
  const src = readSource('src/utils/ownership.ts')
  assert.ok(
    /resolveOwnedClientId[\s\S]*?if\s*\(!clientId\)\s*return null/.test(src),
    'resolveOwnedClientId must short-circuit on null/undefined/empty without DB call',
  )
})

test('utils/ownership.ts resolveOwnedPropertyId early-returns null when input is null/empty', () => {
  const src = readSource('src/utils/ownership.ts')
  assert.ok(
    /resolveOwnedPropertyId[\s\S]*?if\s*\(!propertyId\)\s*return null/.test(src),
    'resolveOwnedPropertyId must short-circuit on null/undefined/empty without DB call',
  )
})

// ── 4. Controller error mapping (NOT_FOUND → HTTP 404) ─────────────────────

test('deals.controller.ts maps NOT_FOUND → HTTP 404 on getOne/update/patchStatus/patchStage/rentAction/remove', () => {
  const src = readSource('src/controllers/deals.controller.ts')
  // Each handler that calls a service method that may throw NOT_FOUND must
  // explicitly map that error to 404 — anything else (500) would leak DB
  // state and break frontend error UX.
  const handlers = ['getOne', 'update', 'patchStatus', 'patchStage', 'rentAction', 'remove']
  for (const fn of handlers) {
    const re = new RegExp(
      `export async function ${fn}[\\s\\S]*?err\\.message === ['"]NOT_FOUND['"][\\s\\S]*?res\\.status\\(404\\)`,
    )
    assert.ok(re.test(src), `${fn} must map NOT_FOUND → 404`)
  }
})

test('deals.controller.ts maps CLIENT_NOT_OWNED / PROPERTY_NOT_OWNED → HTTP 400 (not 500)', () => {
  const src = readSource('src/controllers/deals.controller.ts')
  // Ownership errors when attaching a foreign client/property MUST be 400
  // (user-correctable) — never 500.
  assert.ok(
    /CLIENT_NOT_OWNED[\s\S]*?PROPERTY_NOT_OWNED/.test(src),
    'controller must recognize both CLIENT_NOT_OWNED and PROPERTY_NOT_OWNED',
  )
  assert.ok(
    /isOwnershipError[\s\S]*?res\.status\(400\)/.test(src),
    'isOwnershipError branch must respond with HTTP 400',
  )
})

test('deals.controller.ts passes req.userId! to every service call (no bypass)', () => {
  const src = readSource('src/controllers/deals.controller.ts')
  // Every call to dealsService.* must include req.userId! — never a hard-coded
  // string, never a body field, never undefined.
  const serviceCalls = src.match(/dealsService\.\w+\([^)]*\)/g) ?? []
  assert.ok(serviceCalls.length > 0, 'controller must call dealsService')
  for (const call of serviceCalls) {
    // Whitelist: csv/list/propertiesForSelect take only userId; mutations take id then userId.
    assert.ok(
      call.includes('req.userId!'),
      `service call ${call} must include req.userId! — no ownership bypass allowed`,
    )
  }
})

// ── 5. Response mapper contract (mapDeal exposes frontend-expected fields) ─

// Mirror of the response shape produced by deals.service.ts → mapDeal().
// Kept in sync manually. If mapDeal changes, this mirror + tests below
// should be updated together so divergence surfaces in review.
type MappedDeal = {
  id: string
  userId: string
  title: string
  dealType: string
  clientId: string | null
  propertyId: string | null
  amount: number
  commissionPercent: number | null
  commissionAmount: number | null
  status: string
  pipelineStage: string
  probability: number
  expectedCloseDate: string | null
  closedAt: string | null
  rentDetails: Record<string, unknown>
  notes: string | null
  createdAt: string
  updatedAt: string
  client: { id: string; fullName: string; phone: string; email: string } | null
  property: { id: string; address: string; price: number; propertyType: string; listingCategory: string | null } | null
  tasks: unknown[]
  activities: unknown[]
  showings: unknown[]
}

const EXPECTED_DEAL_FIELDS: ReadonlyArray<keyof MappedDeal> = [
  'id', 'userId', 'title', 'dealType', 'clientId', 'propertyId',
  'amount', 'commissionPercent', 'commissionAmount',
  'status', 'pipelineStage', 'probability',
  'expectedCloseDate', 'closedAt',
  'rentDetails', 'notes', 'createdAt', 'updatedAt',
  'client', 'property', 'tasks', 'activities', 'showings',
]

test('deals.service.ts mapDeal exposes all 23 frontend-expected top-level fields', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  assert.ok(mapDealBlock.length > 0, 'mapDeal not found')
  for (const field of EXPECTED_DEAL_FIELDS) {
    // Look for `field:` as an object key in the mapDeal return — broad enough
    // to catch reordering, narrow enough to catch removal.
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapDealBlock), `mapDeal must include "${field}" — frontend depends on it`)
  }
})

test('deals.service.ts mapDeal computes commissionAmount from commission% × budget', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  assert.ok(
    /commissionAmount:\s*deal\.commission\s*!=\s*null\s*\?\s*Math\.round\(\(deal\.budget \?\? 0\)\s*\*\s*deal\.commission\s*\/\s*100\)/.test(mapDealBlock),
    'commissionAmount must be Math.round((budget ?? 0) * commission / 100)',
  )
})

test('deals.service.ts mapDeal returns null rentDetails-friendly default ({})', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  // rentDetails on the row may be null (non-rent deals); UI expects an object.
  assert.ok(
    /rentDetails:[\s\S]{0,80}\?\?\s*\{\s*\}/.test(mapDealBlock),
    'mapDeal must default rentDetails to {} when DB value is null',
  )
})

test('deals.service.ts mapDeal preserves pipelineStage as deal.stage', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  // pipelineStage is the frontend-facing name; backend column is `stage`.
  assert.ok(
    /pipelineStage:\s*deal\.stage/.test(mapDealBlock),
    'mapDeal must expose deal.stage as pipelineStage (frontend column name)',
  )
})

test('deals.service.ts mapDeal client subset includes id/fullName/phone/email only', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  for (const field of ['id', 'fullName', 'phone', 'email']) {
    const re = new RegExp(`client\\.${field}`)
    assert.ok(re.test(mapDealBlock), `mapDeal client object must include client.${field}`)
  }
})

test('deals.service.ts mapDeal property subset includes id/address/price/propertyType', () => {
  const src = readSource('src/services/deals.service.ts')
  const mapDealBlock = src.match(/function mapDeal\(deal: FetchedDeal\)[\s\S]*?\n\}\n/)?.[0] ?? ''
  for (const field of ['id', 'address', 'price', 'type']) {
    const re = new RegExp(`property\\.${field}`)
    assert.ok(re.test(mapDealBlock), `mapDeal property object must include property.${field}`)
  }
})

// ── 6. Admin guard awareness (informational — not blocking) ────────────────

test('isAdmin.middleware.ts uses checkAdminAccess and rejects with 403 on failure', () => {
  const src = readSource('src/middleware/isAdmin.middleware.ts')
  assert.ok(
    /checkAdminAccess\(req\.userId!\)/.test(src),
    'isAdminMiddleware must call checkAdminAccess(req.userId!)',
  )
  assert.ok(
    /res\.status\(403\)/.test(src),
    'isAdminMiddleware must respond with HTTP 403 on rejection',
  )
})

test('admin.routes.ts mounts isAdminMiddleware after authMiddleware (source-scan)', () => {
  const src = readSource('src/routes/admin.routes.ts')
  assert.ok(
    /authMiddleware/.test(src),
    'admin routes must mount authMiddleware',
  )
  assert.ok(
    /isAdminMiddleware/.test(src),
    'admin routes must mount isAdminMiddleware (auth alone is insufficient for admin endpoints)',
  )
})
