import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks route/controller ownership + relation-ownership contract tests
// (ARCH-REFACTOR-1G.4 — replicates the 1G.3 Deals pattern for Tasks.)
//
// Tasks have NO service file — the controller does Prisma calls directly.
// This file tests the controller-level ownership filters AND the relation-
// ownership checks for dealId / clientId (assertDealOwned / assertClientOwned).
//
// One regression test in this file documents the 1G.4 fix: previously the
// `clientId` field on task create was NOT ownership-checked, allowing a
// malicious user to link a task to another user's client and read the
// foreign client's fullName/phone/email via the listed task's `client`
// include. The fix added `assertClientOwned(clientId, userId)` next to the
// existing `assertDealOwned(dealId, userId)`. See the test marked
// "regression for 1G.4 fix" below.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function readSource(relativePath: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, relativePath), 'utf8')
}

// ── 1. Routes mount authMiddleware + Zod validation ─────────────────────────

test('tasks.routes.ts mounts authMiddleware at the router level', () => {
  const src = readSource('src/routes/tasks.routes.ts')
  assert.ok(
    /import\s*\{\s*authMiddleware\s*\}\s*from\s*['"]\.\.\/middleware\/auth\.middleware['"]/.test(src),
    'must import authMiddleware',
  )
  assert.ok(
    /router\.use\(authMiddleware\)/.test(src),
    'router.use(authMiddleware) must protect every tasks endpoint',
  )
})

test('tasks.routes.ts mounts Zod validation on create + update', () => {
  const src = readSource('src/routes/tasks.routes.ts')
  assert.ok(
    /router\.post\(\s*['"]\/['"]\s*,\s*validate\(CreateTaskSchema\)/.test(src),
    'POST / must validate with CreateTaskSchema',
  )
  assert.ok(
    /router\.patch\(\s*['"]\/:id['"]\s*,\s*validate\(UpdateTaskSchema\)/.test(src),
    'PATCH /:id must validate with UpdateTaskSchema',
  )
})

test('tasks.routes.ts exposes all 4 expected CRUD endpoints', () => {
  const src = readSource('src/routes/tasks.routes.ts')
  const expected = [
    /router\.get\(\s*['"]\/['"]\s*,/,
    /router\.post\(\s*['"]\/['"]\s*,/,
    /router\.patch\(\s*['"]\/:id['"]\s*,/,
    /router\.delete\(\s*['"]\/:id['"]\s*,/,
  ]
  for (const re of expected) {
    assert.ok(re.test(src), `missing route definition: ${re}`)
  }
})

// ── 2. Controller-level ownership filters (no service file) ─────────────────

test('tasks.controller.ts list filters by req.userId!', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const listBlock = src.match(/export async function list[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findMany\(\s*\{\s*where:\s*\{\s*userId:\s*req\.userId!\s*\}/.test(listBlock),
    'list must filter by userId: req.userId!',
  )
})

test('tasks.controller.ts create attaches userId on the new row', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const createBlock = src.match(/export async function create[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.create\(\s*\{\s*data:\s*\{[\s\S]*?\buserId:\s*req\.userId!/.test(createBlock),
    'create must set userId: req.userId! on the new row',
  )
})

test('tasks.controller.ts update verifies ownership before mutating', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const updateBlock = src.match(/export async function update[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId:\s*req\.userId!\s*\}/.test(updateBlock),
    'update must check ownership via findFirst({ id, userId: req.userId! })',
  )
  assert.ok(
    /if\s*\(!existing\)\s*return\s*res\.status\(404\)/.test(updateBlock),
    'update must return 404 when ownership check fails',
  )
})

test('tasks.controller.ts remove verifies ownership before deleting', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const removeBlock = src.match(/export async function remove[\s\S]*?(?=\n$|\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId:\s*req\.userId!\s*\}/.test(removeBlock),
    'remove must check ownership via findFirst({ id, userId: req.userId! })',
  )
  assert.ok(
    /if\s*\(!existing\)\s*return\s*res\.status\(404\)/.test(removeBlock),
    'remove must return 404 when ownership check fails',
  )
})

// ── 3. Relation ownership: dealId + clientId on create ──────────────────────

test('tasks.controller.ts create verifies dealId ownership via assertDealOwned', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const createBlock = src.match(/export async function create[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /if\s*\(dealId\)\s*\{\s*await assertDealOwned\(/.test(createBlock),
    'create must call assertDealOwned when dealId is present',
  )
})

test('tasks.controller.ts create verifies clientId ownership via assertClientOwned (regression for 1G.4 fix)', () => {
  // Before 1G.4, clientId was stored without ownership check — a malicious
  // user could craft a payload with another user's clientId and the task
  // would link to that foreign client. When listed with `include: { client }`
  // the foreign client's fullName/phone/email would leak back to the
  // attacker. The fix mirrors the existing assertDealOwned pattern.
  const src = readSource('src/controllers/tasks.controller.ts')
  const createBlock = src.match(/export async function create[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /assertClientOwned/.test(createBlock),
    'create must call assertClientOwned when clientId is present (P0 fix from 1G.4)',
  )
  assert.ok(
    /if\s*\(resolvedClientId\)\s*\{\s*await assertClientOwned\(resolvedClientId,\s*req\.userId!\)/.test(createBlock) ||
    /if\s*\(\w+\)\s*\{\s*await assertClientOwned\([^,]+,\s*req\.userId!\)/.test(createBlock),
    'assertClientOwned must be guarded by truthy check and called with userId',
  )
})

test('tasks.controller.ts create maps DEAL_NOT_OWNED + CLIENT_NOT_OWNED → HTTP 404', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const createBlock = src.match(/export async function create[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /err\.message === ['"]DEAL_NOT_OWNED['"][\s\S]*?res\.status\(404\)/.test(createBlock),
    'DEAL_NOT_OWNED must map to 404',
  )
  assert.ok(
    /err\.message === ['"]CLIENT_NOT_OWNED['"][\s\S]*?res\.status\(404\)/.test(createBlock),
    'CLIENT_NOT_OWNED must map to 404 (1G.4 fix mapping)',
  )
})

test('tasks.controller.ts imports assertDealOwned AND assertClientOwned from utils/ownership', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  assert.ok(
    /import\s*\{[^}]*assertClientOwned[^}]*\}\s*from\s*['"]\.\.\/utils\/ownership['"]/.test(src),
    'must import assertClientOwned',
  )
  assert.ok(
    /import\s*\{[^}]*assertDealOwned[^}]*\}\s*from\s*['"]\.\.\/utils\/ownership['"]/.test(src),
    'must import assertDealOwned',
  )
})

// ── 4. Response mapper (mapTask) ────────────────────────────────────────────

const EXPECTED_TASK_FIELDS = [
  'id', 'userId', 'dealId', 'clientId', 'title', 'description',
  'status', 'priority', 'dueAt', 'completedAt', 'createdAt', 'updatedAt',
  'client', 'deal',
] as const

test('tasks.controller.ts mapTask exposes all 14 frontend-expected fields', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const mapBlock = src.match(/function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(mapBlock.length > 0, 'mapTask not found')
  for (const field of EXPECTED_TASK_FIELDS) {
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapBlock), `mapTask must include "${field}" — frontend depends on it`)
  }
})

test('tasks.controller.ts mapTask exposes nested client subset (id/fullName/phone/email)', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const mapBlock = src.match(/function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  for (const field of ['id', 'fullName', 'phone', 'email']) {
    const re = new RegExp(`task\\.client\\.${field}`)
    assert.ok(re.test(mapBlock), `mapTask client subset must include client.${field}`)
  }
})

test('tasks.controller.ts mapTask exposes nested deal subset (id/amount/status)', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const mapBlock = src.match(/function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(/task\.deal\.id/.test(mapBlock), 'mapTask deal subset must include deal.id')
  assert.ok(/task\.deal\.budget/.test(mapBlock), 'mapTask deal subset must map deal.budget')
  assert.ok(/task\.deal\.status/.test(mapBlock), 'mapTask deal subset must include deal.status')
})

test('tasks.controller.ts mapTask defaults priority to "medium" when undefined', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const mapBlock = src.match(/function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /priority:\s*task\.priority\s*\?\?\s*['"]medium['"]/.test(mapBlock),
    'mapTask must default priority to "medium"',
  )
})

test('tasks.controller.ts mapTask serializes dates as ISO strings', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  const mapBlock = src.match(/function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /dueAt:\s*task\.dueDate\s*\?\s*task\.dueDate\.toISOString\(\)/.test(mapBlock),
    'mapTask must convert dueDate to ISO string',
  )
  assert.ok(
    /completedAt:\s*task\.completedAt\s*\?\s*task\.completedAt\.toISOString\(\)/.test(mapBlock),
    'mapTask must convert completedAt to ISO string',
  )
  assert.ok(
    /createdAt:\s*task\.createdAt\.toISOString\(\)/.test(mapBlock),
    'mapTask must convert createdAt to ISO string',
  )
})
