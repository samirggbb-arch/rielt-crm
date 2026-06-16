import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import { mapTask } from '../src/services/tasks.service'

// ─────────────────────────────────────────────────────────────────────────────
// TASKS-SERVICE-EXTRACT-1 / BL-189 — service behavior + source-scan tests.
//
// Covers:
//   - mapTask (the exported pure mapper)
//   - listTasks/createTask/updateTask/deleteTask Prisma semantics
//     (where/include/orderBy/data) via source-scan
//   - controller is now thin: no prisma import, no direct prisma.* calls,
//     no ownership imports — delegates to tasksService.*
//   - HTTP status mapping (400/404/500) preserved in controller
//   - schema validation contracts kept (BL-181 carry-over)
//
// Service implementation: backend/src/services/tasks.service.ts
// Controller (thin): backend/src/controllers/tasks.controller.ts
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const SERVICE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'services', 'tasks.service.ts'),
  'utf8',
)
const CONTROLLER_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'tasks.controller.ts'),
  'utf8',
)

const NOW = new Date('2026-05-31T00:00:00.000Z')

// ── 1. mapTask behavior (pure exported function) ──────────────────────────

test('mapTask: empty client/deal → null and clientId preserved', () => {
  const result = mapTask({
    id: 't1', dealId: null, clientId: 'c1', userId: 'u1', title: 'A',
    description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client: null, deal: null,
  })
  assert.equal(result.clientId, 'c1')
  assert.equal(result.client, null)
  assert.equal(result.deal, null)
  assert.equal(result.dealId, null)
})

test('mapTask: client subset projection (id/fullName/phone/email)', () => {
  const client = { id: 'c1', fullName: 'Иван', phone: '+79001234567', email: 'ivan@example.com' }
  const result = mapTask({
    id: 't', dealId: null, clientId: 'c1', userId: 'u1', title: 'T',
    description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client, deal: null,
  })
  assert.deepEqual(result.client, client)
})

test('mapTask: deal subset maps budget → amount (null budget → 0)', () => {
  const dealWithBudget = { id: 'd', budget: 5_000_000, status: 'active' }
  const a = mapTask({
    id: 't', dealId: 'd', clientId: null, userId: 'u', title: 'T',
    description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client: null, deal: dealWithBudget,
  })
  assert.deepEqual(a.deal, { id: 'd', amount: 5_000_000, status: 'active' })

  const dealNullBudget = { id: 'd2', budget: null, status: 'inquiry' }
  const b = mapTask({
    id: 't', dealId: 'd2', clientId: null, userId: 'u', title: 'T',
    description: null, priority: 'medium', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW, client: null, deal: dealNullBudget,
  })
  assert.equal(b.deal!.amount, 0)
})

test('mapTask: priority defaults to "medium" when undefined', () => {
  const result = mapTask({
    id: 't', dealId: null, clientId: null, userId: 'u', title: 'T',
    description: null, priority: undefined,
    status: 'open', dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.priority, 'medium')
})

test('mapTask: description defaults to null when undefined', () => {
  const result = mapTask({
    id: 't', dealId: null, clientId: null, userId: 'u', title: 'T',
    priority: 'low', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.equal(result.description, null)
})

test('mapTask: dueDate/completedAt/createdAt serialised as ISO strings', () => {
  const dueDate = new Date('2026-06-15T09:00:00.000Z')
  const completedAt = new Date('2026-06-10T12:00:00.000Z')
  const result = mapTask({
    id: 't', dealId: null, clientId: null, userId: 'u', title: 'T',
    description: null, priority: 'high', status: 'done',
    dueDate, completedAt, createdAt: NOW,
  })
  assert.equal(result.dueAt, '2026-06-15T09:00:00.000Z')
  assert.equal(result.completedAt, '2026-06-10T12:00:00.000Z')
  assert.equal(result.createdAt, '2026-05-31T00:00:00.000Z')
  assert.equal(result.updatedAt, '2026-05-31T00:00:00.000Z')
})

test('mapTask: emits exactly the 14 frontend-expected keys (no extras)', () => {
  const result = mapTask({
    id: 't', dealId: null, clientId: null, userId: 'u', title: 'T',
    description: null, priority: 'low', status: 'open',
    dueDate: null, completedAt: null, createdAt: NOW,
  })
  assert.deepEqual(
    Object.keys(result).sort(),
    [
      'client', 'clientId', 'completedAt', 'createdAt', 'deal', 'dealId',
      'description', 'dueAt', 'id', 'priority', 'status', 'title',
      'updatedAt', 'userId',
    ],
  )
})

// ── 2. Service: listTasks Prisma semantics (source-scan) ──────────────────

test('listTasks: where filters by { userId } and uses shared TASK_INCLUDE', () => {
  const block = SERVICE_SRC.match(/export async function listTasks[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(/where:\s*\{\s*userId\s*\}/.test(block), 'listTasks where: { userId }')
  assert.ok(/include:\s*TASK_INCLUDE/.test(block), 'listTasks uses shared TASK_INCLUDE')
  assert.ok(/orderBy:\s*\[\s*\.\.\.TASK_ORDER_BY\s*\]/.test(block), 'listTasks uses shared TASK_ORDER_BY')
  assert.ok(/return\s+tasks\.map\(mapTask\)/.test(block), 'listTasks returns mapped array')
})

test('TASK_INCLUDE preserves client subset (id/fullName/phone/email)', () => {
  // The shape is read by frontend; dropping a field silently breaks the
  // task QuickView client header. Pin literal.
  assert.ok(
    /client:\s*\{\s*select:\s*\{\s*id:\s*true,\s*fullName:\s*true,\s*phone:\s*true,\s*email:\s*true\s*\}\s*\}/.test(SERVICE_SRC),
    'TASK_INCLUDE client select must remain id/fullName/phone/email',
  )
})

test('TASK_INCLUDE preserves deal subset (id/budget/status)', () => {
  assert.ok(
    /deal:\s*\{\s*select:\s*\{\s*id:\s*true,\s*budget:\s*true,\s*status:\s*true\s*\}\s*\}/.test(SERVICE_SRC),
    'TASK_INCLUDE deal select must remain id/budget/status',
  )
})

test('TASK_ORDER_BY preserved as [{ dueDate: asc }, { createdAt: desc }]', () => {
  assert.ok(
    /TASK_ORDER_BY\s*=\s*\[\s*\{\s*dueDate:\s*['"]asc['"]\s*\}\s*,\s*\{\s*createdAt:\s*['"]desc['"]\s*\}\s*\]/.test(SERVICE_SRC),
    'orderBy literal must remain [{ dueDate: asc }, { createdAt: desc }]',
  )
})

// ── 3. Service: createTask Prisma semantics ───────────────────────────────

test('createTask: validates title and throws TITLE_REQUIRED', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /!title\s*\|\|\s*typeof title !==\s*['"]string['"]\s*\|\|\s*!title\.trim\(\)/.test(block),
    'createTask must guard !title || typeof title !== "string" || !title.trim()',
  )
  assert.ok(
    /throw\s+new\s+Error\(\s*['"]TITLE_REQUIRED['"]\s*\)/.test(block),
    'createTask must throw new Error("TITLE_REQUIRED")',
  )
})

test('createTask: priority allowlist (low/medium/high) with medium default', () => {
  assert.ok(
    /PRIORITY_VALUES\s*=\s*\[\s*['"]low['"]\s*,\s*['"]medium['"]\s*,\s*['"]high['"]\s*\]/.test(SERVICE_SRC),
    'PRIORITY_VALUES must remain [low, medium, high]',
  )
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /priority:\s*typeof priority === ['"]string['"]\s*&&\s*\(PRIORITY_VALUES as readonly string\[\]\)\.includes\(priority\)\s*\?\s*priority\s*:\s*['"]medium['"]/.test(block),
    'createTask must fall back to "medium" for invalid priority',
  )
})

test('createTask: clientId trim → null when empty, kept when present, ownership asserted', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /const resolvedClientId\s*=\s*typeof clientId === ['"]string['"]\s*&&\s*clientId\.trim\(\)\s*\?\s*clientId\.trim\(\)\s*:\s*null/.test(block),
    'createTask must trim clientId and coerce empty → null',
  )
  assert.ok(
    /if\s*\(resolvedClientId\)\s*\{\s*await assertClientOwned\(resolvedClientId,\s*userId\)/.test(block),
    'createTask must call assertClientOwned only when resolvedClientId is truthy',
  )
})

test('createTask: dealId ownership asserted when present', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /if\s*\(dealId\)\s*\{\s*await assertDealOwned\(\s*String\(dealId\)\s*,\s*userId\s*\)/.test(block),
    'createTask must call assertDealOwned(String(dealId), userId) when dealId present',
  )
})

test('createTask: description trimmed and capped at 2000 chars (preserves input)', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /description:\s*typeof description === ['"]string['"]\s*&&\s*description\.trim\(\)\s*\?\s*description\.trim\(\)\.slice\(0,\s*2000\)\s*:\s*null/.test(block),
    'createTask description must trim and slice(0, 2000)',
  )
})

test('createTask: dueAt → dueDate Date conversion preserved', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /dueDate:\s*typeof dueAt === ['"]string['"]\s*&&\s*dueAt\s*\?\s*new Date\(dueAt\)\s*:\s*null/.test(block),
    'createTask dueDate must convert dueAt string to new Date(dueAt) or null',
  )
})

test('createTask: returns mapTask(task) and uses TASK_INCLUDE on create', () => {
  const block = SERVICE_SRC.match(/export async function createTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(/include:\s*TASK_INCLUDE/.test(block), 'createTask must include relations via TASK_INCLUDE')
  assert.ok(/return mapTask\(task\)/.test(block), 'createTask must return mapTask(task)')
})

// ── 4. Service: updateTask Prisma semantics ───────────────────────────────

test('updateTask: ownership findFirst → TASK_NOT_FOUND when missing', () => {
  const block = SERVICE_SRC.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}\s*\}\)/.test(block),
    'updateTask must check ownership with findFirst({ where: { id, userId } })',
  )
  assert.ok(
    /if\s*\(!existing\)\s*\{\s*throw\s+new\s+Error\(\s*['"]TASK_NOT_FOUND['"]/.test(block),
    'updateTask must throw TASK_NOT_FOUND when existing is null',
  )
})

test('updateTask: status="done" sets completedAt = new Date(); any other status sets completedAt = null', () => {
  const block = SERVICE_SRC.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /data\['completedAt'\]\s*=\s*status === ['"]done['"]\s*\?\s*new Date\(\)\s*:\s*null/.test(block),
    'updateTask completedAt toggle must remain status === "done" ? new Date() : null',
  )
})

test('updateTask: selective field updates (title/description/priority/dueAt) preserved', () => {
  const block = SERVICE_SRC.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(
    /if\s*\(title !== undefined\)\s*data\['title'\]\s*=\s*String\(title\)\.trim\(\)/.test(block),
    'updateTask title must trim',
  )
  assert.ok(
    /if\s*\(description !== undefined\)\s*data\['description'\]\s*=\s*description\s*\?\s*String\(description\)\.trim\(\)\.slice\(0,\s*2000\)\s*:\s*null/.test(block),
    'updateTask description must trim+cap2000 or null',
  )
  assert.ok(
    /if\s*\(priority !== undefined\)\s*data\['priority'\]\s*=\s*priority/.test(block),
    'updateTask priority must pass through (no allowlist in update — preserved pre-BL-189 behavior)',
  )
  assert.ok(
    /if\s*\(dueAt !== undefined\)\s*data\['dueDate'\]\s*=\s*dueAt\s*\?\s*new Date\(dueAt\)\s*:\s*null/.test(block),
    'updateTask dueAt → dueDate conversion must remain',
  )
})

test('updateTask: include + mapTask preserved', () => {
  const block = SERVICE_SRC.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(/include:\s*TASK_INCLUDE/.test(block))
  assert.ok(/return mapTask\(task\)/.test(block))
})

// TASK-LIST-DETAIL-UX-AUDIT-1 — editing a task (title/desc/priority/dueAt/status) must NEVER
// touch the client/deal link. The web edit form omits clientId/dealId from the PATCH, and the
// service must not write them either, so an unrelated edit can't wipe the linked client/deal.
test('updateTask: never writes clientId/dealId (linked client/deal preserved on edit)', () => {
  const block = SERVICE_SRC.match(/export async function updateTask[\s\S]*?(?=\nexport )/)?.[0] ?? ''
  assert.ok(block.length > 0, 'updateTask present')
  assert.ok(!/data\[['"]clientId['"]\]\s*=/.test(block), 'updateTask must not assign data.clientId')
  assert.ok(!/data\[['"]dealId['"]\]\s*=/.test(block), 'updateTask must not assign data.dealId')
})

// ── 5. Service: deleteTask semantics ──────────────────────────────────────

test('deleteTask: ownership findFirst → TASK_NOT_FOUND, then prisma.dealTask.delete', () => {
  const block = SERVICE_SRC.match(/export async function deleteTask[\s\S]*?$/)?.[0] ?? ''
  assert.ok(
    /prisma\.dealTask\.findFirst\(\s*\{\s*where:\s*\{\s*id,\s*userId\s*\}\s*\}\)/.test(block),
    'deleteTask must check ownership',
  )
  assert.ok(
    /throw\s+new\s+Error\(\s*['"]TASK_NOT_FOUND['"]\s*\)/.test(block),
    'deleteTask must throw TASK_NOT_FOUND when missing',
  )
  assert.ok(
    /prisma\.dealTask\.delete\(\s*\{\s*where:\s*\{\s*id\s*\}\s*\}\)/.test(block),
    'deleteTask must call prisma.dealTask.delete({ where: { id } })',
  )
})

// ── 6. Controller: thin form invariants ───────────────────────────────────

test('controller: no longer imports prisma directly', () => {
  assert.ok(
    !/from\s+['"]\.\.\/utils\/prisma['"]/.test(CONTROLLER_SRC),
    'tasks.controller must NOT import from utils/prisma (BL-189 extraction guard)',
  )
  assert.ok(
    !/import\s+prisma/.test(CONTROLLER_SRC),
    'tasks.controller must NOT have any "import prisma" line',
  )
})

test('controller: no direct prisma.* calls', () => {
  assert.ok(
    !/\bprisma\.\w+\(/.test(CONTROLLER_SRC),
    'tasks.controller must NOT contain prisma.<model>.* calls (BL-189 extraction guard)',
  )
})

test('controller: no longer imports assertDealOwned / assertClientOwned (moved to service)', () => {
  assert.ok(
    !/assertDealOwned/.test(CONTROLLER_SRC),
    'tasks.controller must NOT reference assertDealOwned (moved to tasks.service)',
  )
  assert.ok(
    !/assertClientOwned/.test(CONTROLLER_SRC),
    'tasks.controller must NOT reference assertClientOwned (moved to tasks.service)',
  )
})

test('controller: imports tasks service via namespace', () => {
  assert.ok(
    /import\s+\*\s+as\s+tasksService\s+from\s+['"]\.\.\/services\/tasks\.service['"]/.test(CONTROLLER_SRC),
    'tasks.controller must import * as tasksService from ../services/tasks.service',
  )
})

test('controller: imports validator helpers from validators/tasks.validator (BL-190)', () => {
  assert.ok(
    /import\s*\{[\s\S]*?TaskValidationError[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(CONTROLLER_SRC),
    'tasks.controller must import TaskValidationError from ../validators/tasks.validator',
  )
  assert.ok(
    /import\s*\{[\s\S]*?validateCreateTaskBody[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(CONTROLLER_SRC),
    'tasks.controller must import validateCreateTaskBody from ../validators/tasks.validator',
  )
  assert.ok(
    /import\s*\{[\s\S]*?validateUpdateTaskBody[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(CONTROLLER_SRC),
    'tasks.controller must import validateUpdateTaskBody from ../validators/tasks.validator',
  )
})

test('controller: does NOT inline-parse with *Schema.safeParse (BL-190 — must go through validator helper)', () => {
  assert.ok(
    !/CreateTaskSchema\.safeParse|UpdateTaskSchema\.safeParse/.test(CONTROLLER_SRC),
    'tasks.controller must not call CreateTaskSchema.safeParse / UpdateTaskSchema.safeParse directly — go through validateCreateTaskBody / validateUpdateTaskBody',
  )
  assert.ok(
    !/CreateTaskSchema|UpdateTaskSchema/.test(CONTROLLER_SRC),
    'tasks.controller must not reference *TaskSchema directly (validator owns the schema reference)',
  )
})

test('controller: 4 handlers delegate to tasksService (create/update consume validated body)', () => {
  // list → listTasks(req.userId!)
  assert.ok(
    /tasksService\.listTasks\(\s*req\.userId!\s*\)/.test(CONTROLLER_SRC),
    'list handler must call tasksService.listTasks(req.userId!)',
  )
  // create → createTask(req.userId!, body) — `body` is the validator's
  // return value, NOT req.body. Pin both: validator is called, and its
  // return is passed to the service.
  assert.ok(
    /const body\s*=\s*validateCreateTaskBody\(\s*req\.body\s*\)/.test(CONTROLLER_SRC),
    'create handler must validate via validateCreateTaskBody(req.body)',
  )
  assert.ok(
    /tasksService\.createTask\(\s*req\.userId!\s*,\s*body\s*\)/.test(CONTROLLER_SRC),
    'create handler must pass the validated `body` (not req.body) to tasksService.createTask',
  )
  // update → validator + updateTask(req.userId!, id, body)
  assert.ok(
    /const body\s*=\s*validateUpdateTaskBody\(\s*req\.body\s*\)/.test(CONTROLLER_SRC),
    'update handler must validate via validateUpdateTaskBody(req.body)',
  )
  assert.ok(
    /tasksService\.updateTask\(\s*req\.userId!\s*,\s*id\s*,\s*body\s*\)/.test(CONTROLLER_SRC),
    'update handler must pass the validated `body` (not req.body) to tasksService.updateTask',
  )
  // remove → deleteTask(req.userId!, id)
  assert.ok(
    /tasksService\.deleteTask\(\s*req\.userId!\s*,\s*id\s*\)/.test(CONTROLLER_SRC),
    'remove handler must call tasksService.deleteTask(req.userId!, id)',
  )
})

test('controller: TaskValidationError → respondValidationError(res, err.details) in create + update (BL-190 envelope + BL-191 helper)', () => {
  // After BL-191 the literal 400 envelope lives in
  // backend/src/utils/respond-error.ts and is reached via the shared
  // helper. Two handlers (create, update) catch TaskValidationError
  // and call the helper. Pin both call-sites.
  const envelopeRe = /err\s+instanceof\s+TaskValidationError[\s\S]{0,200}return\s+respondValidationError\(\s*res\s*,\s*err\.details\s*\)/g
  const matches = CONTROLLER_SRC.match(envelopeRe) ?? []
  assert.equal(
    matches.length,
    2,
    `Expected respondValidationError(res, err.details) to be called in 2 handlers (create + update). Found ${matches.length} occurrences.`,
  )
})

test('controller: response codes preserved (201 on create, success:true on delete)', () => {
  assert.ok(
    /res\.status\(201\)\.json\(task\)/.test(CONTROLLER_SRC),
    'create handler must respond 201',
  )
  assert.ok(
    /res\.json\(\s*\{\s*success:\s*true\s*\}\s*\)/.test(CONTROLLER_SRC),
    'remove handler must respond { success: true }',
  )
})

test('controller: 500 fallback messages preserved per handler', () => {
  // BL-189 preserves the per-handler 500 message texts so any backend
  // log filter or monitoring rule that grepped for these strings keeps
  // working.
  for (const msg of [
    'Failed to fetch tasks',
    'Failed to create task',
    'Failed to update task',
    'Failed to delete task',
  ]) {
    assert.ok(
      new RegExp(msg).test(CONTROLLER_SRC),
      `500 message "${msg}" must remain in controller`,
    )
  }
})

// ── 7. Carry-over guards (BL-181 + BL-188) ─────────────────────────────────

test('BL-181 carry-over: tasks routes still expose POST / via tasksController.create', () => {
  const routes = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'routes', 'tasks.routes.ts'),
    'utf8',
  )
  assert.ok(/tasksController\.create/.test(routes), 'POST / must still point at tasksController.create')
  assert.ok(/tasksController\.update/.test(routes), 'PATCH /:id must still point at tasksController.update')
})

test('BL-181 carry-over: CreateTaskSchema clientId still present (schemas.ts unchanged)', () => {
  const schemas = fs.readFileSync(
    path.join(BACKEND_ROOT, 'src', 'validators', 'schemas.ts'),
    'utf8',
  )
  assert.ok(
    /CreateTaskSchema\s*=\s*z\.object\([\s\S]{0,500}clientId/.test(schemas),
    'CreateTaskSchema must still include clientId field (BL-181 / BL-182 contract)',
  )
})

// ── 8. Discipline: no console.* / no native dialogs ───────────────────────

test('discipline: no console.* in service or controller', () => {
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(SERVICE_SRC),
    'tasks.service must remain console-free',
  )
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(CONTROLLER_SRC),
    'tasks.controller must remain console-free',
  )
})

test('discipline: no native dialogs', () => {
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(SERVICE_SRC),
    'tasks.service must not call window.confirm/prompt/alert',
  )
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(CONTROLLER_SRC),
    'tasks.controller must not call window.confirm/prompt/alert',
  )
})
