import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// Tasks route/controller/service ownership + relation-ownership contract tests
// (ARCH-REFACTOR-1G.4 — replicates the 1G.3 Deals pattern for Tasks.
//  Source paths updated in TASKS-SERVICE-EXTRACT-1 / BL-189 because tasks
//  business logic moved from controllers/tasks.controller.ts to
//  services/tasks.service.ts. Controller now translates semantic errors
//  to HTTP codes only.)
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

test('tasks.routes.ts no longer mounts validate() middleware (TASKS-VALIDATOR-EXTRACT-1 / BL-190)', () => {
  // Validation moved to controller via validators/tasks.validator.ts.
  // The routes file should no longer import or use validate() / Create*
  // / Update* schemas — those are reached transitively through the
  // controller now. We strip comments before scanning so a literal
  // word inside an explanatory comment does not trip the guard.
  const raw = readSource('src/routes/tasks.routes.ts')
  const code = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/\bvalidate\(/.test(code),
    'tasks.routes.ts (after stripping comments) should no longer call validate(...) at the route level',
  )
  assert.ok(
    !/CreateTaskSchema|UpdateTaskSchema/.test(code),
    'tasks.routes.ts (after stripping comments) should no longer reference CreateTaskSchema / UpdateTaskSchema',
  )
  // POST/PATCH still hit the controller — pin the new clean signatures.
  assert.ok(
    /router\.post\(\s*['"]\/['"]\s*,\s*tasksController\.create\s*\)/.test(code),
    'POST / must point directly at tasksController.create',
  )
  assert.ok(
    /router\.patch\(\s*['"]\/:id['"]\s*,\s*tasksController\.update\s*\)/.test(code),
    'PATCH /:id must point directly at tasksController.update',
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

// ── 2. Service-level ownership filters (logic moved here in BL-189) ─────────

test('tasks.service.ts listTasks filters by userId', () => {
  const src = readSource('src/services/tasks.service.ts')
  const listBlock = src.match(/export async function listTasks[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findMany\(\s*\{\s*where:\s*\{\s*userId\s*\}/.test(listBlock),
    'listTasks must filter by { userId }',
  )
})

test('tasks.service.ts createTask attaches userId on the new row', () => {
  const src = readSource('src/services/tasks.service.ts')
  const createBlock = src.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.create\(\s*\{\s*data:\s*\{[\s\S]*?\buserId,/.test(createBlock),
    'createTask must set userId on the new row',
  )
})

test('tasks.service.ts updateTask verifies ownership before mutating', () => {
  const src = readSource('src/services/tasks.service.ts')
  const updateBlock = src.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(updateBlock),
    'updateTask must check ownership via findFirst({ id, userId })',
  )
  assert.ok(
    /throw\s+new\s+Error\(\s*['"]TASK_NOT_FOUND['"]\s*\)/.test(updateBlock),
    'updateTask must throw TASK_NOT_FOUND when ownership check fails',
  )
})

test('tasks.service.ts deleteTask verifies ownership before deleting', () => {
  const src = readSource('src/services/tasks.service.ts')
  const deleteBlock = src.match(/export async function deleteTask[\s\S]*?$/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}/.test(deleteBlock),
    'deleteTask must check ownership via findFirst({ id, userId })',
  )
  assert.ok(
    /throw\s+new\s+Error\(\s*['"]TASK_NOT_FOUND['"]\s*\)/.test(deleteBlock),
    'deleteTask must throw TASK_NOT_FOUND when ownership check fails',
  )
})

// ── 3. Relation ownership: dealId + clientId on create ──────────────────────

test('tasks.service.ts createTask verifies dealId ownership via assertDealOwned', () => {
  const src = readSource('src/services/tasks.service.ts')
  const createBlock = src.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /if\s*\(dealId\)\s*\{\s*await assertDealOwned\(/.test(createBlock),
    'createTask must call assertDealOwned when dealId is present',
  )
})

test('tasks.service.ts createTask verifies clientId ownership via assertClientOwned (regression for 1G.4 fix)', () => {
  // Before 1G.4, clientId was stored without ownership check — a malicious
  // user could craft a payload with another user's clientId and the task
  // would link to that foreign client. When listed with `include: { client }`
  // the foreign client's fullName/phone/email would leak back to the
  // attacker. The fix mirrors the existing assertDealOwned pattern.
  const src = readSource('src/services/tasks.service.ts')
  const createBlock = src.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /assertClientOwned/.test(createBlock),
    'createTask must call assertClientOwned when clientId is present (P0 fix from 1G.4)',
  )
  assert.ok(
    /if\s*\(resolvedClientId\)\s*\{\s*await assertClientOwned\(resolvedClientId,\s*userId\)/.test(createBlock),
    'assertClientOwned must be guarded by truthy check and called with userId',
  )
})

test('tasks.controller.ts maps DEAL_NOT_OWNED + CLIENT_NOT_OWNED + TASK_NOT_FOUND → HTTP 404 (BL-191: via respondError helper)', () => {
  // HTTP status code mapping stays in the controller (HTTP concern). The
  // service throws semantic Error('NAME'); the controller translates to
  // the right status code. After BL-191 status-code mapping goes through
  // the shared `respondError(res, 404, ...)` helper — the 404 literal
  // moved one indirection deep but the wire format is unchanged.
  const src = readSource('src/controllers/tasks.controller.ts')
  assert.ok(
    /err\.message === ['"]DEAL_NOT_OWNED['"][\s\S]{0,200}respondError\(\s*res\s*,\s*404\s*,/.test(src),
    'DEAL_NOT_OWNED must map to respondError(res, 404, ...)',
  )
  assert.ok(
    /err\.message === ['"]CLIENT_NOT_OWNED['"][\s\S]{0,200}respondError\(\s*res\s*,\s*404\s*,/.test(src),
    'CLIENT_NOT_OWNED must map to respondError(res, 404, ...) (1G.4 fix mapping)',
  )
  assert.ok(
    /err\.message === ['"]TASK_NOT_FOUND['"][\s\S]{0,200}respondError\(\s*res\s*,\s*404\s*,/.test(src),
    'TASK_NOT_FOUND must map to respondError(res, 404, ...) (BL-189 path)',
  )
})

test('tasks.controller.ts maps TITLE_REQUIRED → HTTP 400 (BL-191: via respondError helper)', () => {
  const src = readSource('src/controllers/tasks.controller.ts')
  assert.ok(
    /err\.message === ['"]TITLE_REQUIRED['"][\s\S]{0,200}respondError\(\s*res\s*,\s*400\s*,/.test(src),
    'TITLE_REQUIRED must map to respondError(res, 400, ...) (BL-189 mapping preserved; helper-adopted in BL-191)',
  )
})

test('tasks.service.ts imports assertDealOwned AND assertClientOwned from utils/ownership', () => {
  const src = readSource('src/services/tasks.service.ts')
  assert.ok(
    /import\s*\{[^}]*assertClientOwned[^}]*\}\s*from\s*['"]\.\.\/utils\/ownership['"]/.test(src),
    'tasks.service must import assertClientOwned',
  )
  assert.ok(
    /import\s*\{[^}]*assertDealOwned[^}]*\}\s*from\s*['"]\.\.\/utils\/ownership['"]/.test(src),
    'tasks.service must import assertDealOwned',
  )
})

// ── 4. Response mapper (mapTask) ────────────────────────────────────────────

const EXPECTED_TASK_FIELDS = [
  'id', 'userId', 'dealId', 'clientId', 'title', 'description',
  'status', 'priority', 'dueAt', 'completedAt', 'createdAt', 'updatedAt',
  'client', 'deal',
] as const

test('tasks.service.ts mapTask exposes all 14 frontend-expected fields', () => {
  const src = readSource('src/services/tasks.service.ts')
  const mapBlock = src.match(/export function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(mapBlock.length > 0, 'mapTask not found in tasks.service.ts')
  for (const field of EXPECTED_TASK_FIELDS) {
    const re = new RegExp(`\\b${field}:\\s`)
    assert.ok(re.test(mapBlock), `mapTask must include "${field}" — frontend depends on it`)
  }
})

test('tasks.service.ts mapTask exposes nested client subset (id/fullName/phone/email)', () => {
  const src = readSource('src/services/tasks.service.ts')
  const mapBlock = src.match(/export function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  for (const field of ['id', 'fullName', 'phone', 'email']) {
    const re = new RegExp(`task\\.client\\.${field}`)
    assert.ok(re.test(mapBlock), `mapTask client subset must include client.${field}`)
  }
})

test('tasks.service.ts mapTask exposes nested deal subset (id/amount/status)', () => {
  const src = readSource('src/services/tasks.service.ts')
  const mapBlock = src.match(/export function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(/task\.deal\.id/.test(mapBlock), 'mapTask deal subset must include deal.id')
  assert.ok(/task\.deal\.budget/.test(mapBlock), 'mapTask deal subset must map deal.budget')
  assert.ok(/task\.deal\.status/.test(mapBlock), 'mapTask deal subset must include deal.status')
})

test('tasks.service.ts mapTask defaults priority to "medium" when undefined', () => {
  const src = readSource('src/services/tasks.service.ts')
  const mapBlock = src.match(/export function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /priority:\s*task\.priority\s*\?\?\s*['"]medium['"]/.test(mapBlock),
    'mapTask must default priority to "medium"',
  )
})

test('tasks.service.ts mapTask serializes dates as ISO strings', () => {
  const src = readSource('src/services/tasks.service.ts')
  const mapBlock = src.match(/export function mapTask\([\s\S]*?(?=\nexport )/)?.[0] ?? ''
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
