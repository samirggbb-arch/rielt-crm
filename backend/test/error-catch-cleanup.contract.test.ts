import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// ERROR-CATCH-CLEANUP-1 / BL-193 — selective duplication cleanup in
// tasks.controller.ts. Wire format byte-for-byte preserved.
//
// Strategy chosen (Option B from prompt): a tiny local helper
// `handleUnexpectedTaskError(res, message, err)` collapses the duplicated
// `logger.error(...) + respondError(res, 500, ...)` tails of the four
// catch blocks. `next(err)` is NOT used — the global errorMiddleware
// emits a single generic 500 ('Внутренняя ошибка сервера') which would
// change the per-handler 500 message texts pinned since BL-191.
//
// This file pins:
//   - the helper exists with the right shape;
//   - the helper logs via winston.logger.error (preserves payload);
//   - the helper calls respondError(res, 500, message) (preserves
//     envelope);
//   - every unexpected-error catch tail goes through the helper with
//     the exact original per-handler message text;
//   - every semantic branch (TaskValidationError / TITLE_REQUIRED /
//     DEAL_NOT_OWNED / CLIENT_NOT_OWNED / TASK_NOT_FOUND) is unchanged;
//   - tasks.controller does NOT delegate to next(err) (would change
//     500 wire format);
//   - errorMiddleware (BL-192) was NOT modified;
//   - no controller other than tasks was edited;
//   - BL-189/BL-190/BL-191/BL-192 invariants still hold.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const TASKS_CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'tasks.controller.ts'),
  'utf8',
)
const MIDDLEWARE_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'middleware', 'error.middleware.ts'),
  'utf8',
)
const HARDENING_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'test', 'backend-contract-hardening.contract.test.ts'),
  'utf8',
)

// ── 1. Local helper shape ─────────────────────────────────────────────────

test('tasks.controller defines handleUnexpectedTaskError(res, message, err) with the right signature', () => {
  assert.ok(
    /function\s+handleUnexpectedTaskError\(\s*res\s*:\s*Response\s*,\s*message\s*:\s*string\s*,\s*err\s*:\s*unknown\s*\)/.test(TASKS_CTRL_SRC),
    'helper must be defined as `function handleUnexpectedTaskError(res: Response, message: string, err: unknown)`',
  )
})

test('handleUnexpectedTaskError logs via logger.error with the exact payload shape used pre-BL-193', () => {
  // Source-scan the helper body. The literal `logger.error(message,
  // { error: err instanceof Error ? err.message : err })` shape was the
  // boilerplate every catch tail used before BL-193 — preserve it
  // verbatim so server-side log parsers see no diff.
  const helperBody = TASKS_CTRL_SRC.match(/function\s+handleUnexpectedTaskError[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(helperBody.length > 0, 'helper body not found')
  assert.ok(
    /logger\.error\(\s*message\s*,\s*\{\s*error:\s*err\s+instanceof\s+Error\s*\?\s*err\.message\s*:\s*err\s*\}\s*\)/.test(helperBody),
    'helper must call logger.error(message, { error: err instanceof Error ? err.message : err })',
  )
})

test('handleUnexpectedTaskError emits the 500 envelope via respondError(res, 500, message) (byte-for-byte preserve)', () => {
  const helperBody = TASKS_CTRL_SRC.match(/function\s+handleUnexpectedTaskError[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(
    /respondError\(\s*res\s*,\s*500\s*,\s*message\s*\)/.test(helperBody),
    'helper must call respondError(res, 500, message) — passes the per-handler text from the caller',
  )
})

test('handleUnexpectedTaskError does NOT call next(err) (preserves per-handler 500 messages)', () => {
  const helperBody = TASKS_CTRL_SRC.match(/function\s+handleUnexpectedTaskError[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(
    !/next\(\s*err\s*\)/.test(helperBody),
    'helper must NOT call next(err) — the global errorMiddleware would change "Failed to … task(s)" into "Внутренняя ошибка сервера"',
  )
})

// ── 2. Every catch tail uses the helper with the exact original text ──────

test('list catch tail calls handleUnexpectedTaskError(res, "Failed to fetch tasks", err)', () => {
  assert.ok(
    /handleUnexpectedTaskError\(\s*res\s*,\s*['"]Failed to fetch tasks['"]\s*,\s*err\s*\)/.test(TASKS_CTRL_SRC),
    'list handler unexpected catch must call helper with "Failed to fetch tasks"',
  )
})

test('create catch tail calls handleUnexpectedTaskError(res, "Failed to create task", err)', () => {
  assert.ok(
    /handleUnexpectedTaskError\(\s*res\s*,\s*['"]Failed to create task['"]\s*,\s*err\s*\)/.test(TASKS_CTRL_SRC),
    'create handler unexpected catch must call helper with "Failed to create task"',
  )
})

test('update catch tail calls handleUnexpectedTaskError(res, "Failed to update task", err)', () => {
  assert.ok(
    /handleUnexpectedTaskError\(\s*res\s*,\s*['"]Failed to update task['"]\s*,\s*err\s*\)/.test(TASKS_CTRL_SRC),
    'update handler unexpected catch must call helper with "Failed to update task"',
  )
})

test('remove catch tail calls handleUnexpectedTaskError(res, "Failed to delete task", err)', () => {
  assert.ok(
    /handleUnexpectedTaskError\(\s*res\s*,\s*['"]Failed to delete task['"]\s*,\s*err\s*\)/.test(TASKS_CTRL_SRC),
    'remove handler unexpected catch must call helper with "Failed to delete task"',
  )
})

test('every unexpected-error catch tail is helper-wrapped — zero direct respondError(res, 500, …) for the "Failed to …" texts remain', () => {
  // After BL-193 the duplicated 500 emission lives only inside the
  // helper body. Pin that no handler still emits a direct
  // respondError(res, 500, "Failed to …") call. If a future agent
  // tries to drop the helper in one handler this test surfaces it.
  for (const message of [
    'Failed to fetch tasks',
    'Failed to create task',
    'Failed to update task',
    'Failed to delete task',
  ]) {
    const direct = new RegExp(`respondError\\(\\s*res\\s*,\\s*500\\s*,\\s*['"]${message}['"]\\s*\\)`)
    assert.ok(
      !direct.test(TASKS_CTRL_SRC),
      `no direct respondError(res, 500, "${message}") should remain — BL-193 moved this into handleUnexpectedTaskError`,
    )
  }
})

// ── 3. Semantic branches unchanged (BL-189/BL-190/BL-191 wire format) ─────

test('TaskValidationError → respondValidationError(res, err.details) in create + update (BL-190 + BL-191 envelope)', () => {
  const matches = TASKS_CTRL_SRC.match(/err\s+instanceof\s+TaskValidationError[\s\S]{0,200}return\s+respondValidationError\(\s*res\s*,\s*err\.details\s*\)/g) ?? []
  assert.equal(
    matches.length,
    2,
    `validation branch must be present in create + update; found ${matches.length}`,
  )
})

test('TITLE_REQUIRED → respondError(res, 400, "Title required") (semantic envelope unchanged)', () => {
  assert.ok(
    /err\.message === ['"]TITLE_REQUIRED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*400\s*,\s*['"]Title required['"]\s*\)/.test(TASKS_CTRL_SRC),
    'TITLE_REQUIRED 400 envelope must remain exactly as it was after BL-191',
  )
})

test('DEAL_NOT_OWNED + CLIENT_NOT_OWNED + TASK_NOT_FOUND → respondError(res, 404, "<Entity> not found") (semantic envelopes unchanged)', () => {
  assert.ok(
    /err\.message === ['"]DEAL_NOT_OWNED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Deal not found['"]\s*\)/.test(TASKS_CTRL_SRC),
    'DEAL_NOT_OWNED 404 envelope must remain exactly as it was after BL-191',
  )
  assert.ok(
    /err\.message === ['"]CLIENT_NOT_OWNED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Client not found['"]\s*\)/.test(TASKS_CTRL_SRC),
    'CLIENT_NOT_OWNED 404 envelope must remain exactly as it was after BL-191',
  )
  const taskNotFound = TASKS_CTRL_SRC.match(/err\.message === ['"]TASK_NOT_FOUND['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Task not found['"]\s*\)/g) ?? []
  assert.equal(
    taskNotFound.length,
    2,
    `TASK_NOT_FOUND 404 envelope must remain in both update + remove; found ${taskNotFound.length}`,
  )
})

test('tasks.controller does NOT call next(err) anywhere (Option B strategy)', () => {
  // The whole point of BL-193 Option B: 500s stay in this controller
  // so the per-handler texts survive. Pin no `next(err)` call exists
  // in *code* (not comments). Strip JS comments first so that
  // explanatory references in the file header do not trip the guard.
  const code = TASKS_CTRL_SRC
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
  assert.ok(
    !/\bnext\(\s*err\s*\)/.test(code),
    'tasks.controller code must NOT delegate to next(err) — would route 500s through errorMiddleware\'s generic envelope',
  )
})

// ── 4. errorMiddleware (BL-192) was NOT modified ──────────────────────────

test('errorMiddleware still emits respondError(res, 500, "Внутренняя ошибка сервера") (BL-192 carry-over)', () => {
  assert.ok(
    /respondError\(\s*res\s*,\s*500\s*,\s*['"]Внутренняя ошибка сервера['"]\s*\)/.test(MIDDLEWARE_SRC),
    'BL-192 errorMiddleware must remain unchanged — BL-193 must NOT add controller-specific messages to it',
  )
})

test('errorMiddleware still has the BL-192 headersSent → next(err) guard', () => {
  assert.ok(
    /if\s*\(\s*res\.headersSent\s*\)\s*\{\s*return\s+next\(err\)\s*;?\s*\}/.test(MIDDLEWARE_SRC),
    'BL-192 defensive headersSent guard must remain intact',
  )
})

// ── 5. Scope guard: no other controllers touched ──────────────────────────

test('no other controller was edited to use handleUnexpectedTaskError or to call next(err)', () => {
  const others = [
    'auth.controller.ts',
    'clients.controller.ts',
    'deals.controller.ts',
    'properties.controller.ts',
    'admin.controller.ts',
    'settings.controller.ts',
    'analytics.controller.ts',
    'ai.controller.ts',
    'telegram.controller.ts',
    'avito.controller.ts',
  ]
  for (const file of others) {
    const src = fs.readFileSync(
      path.join(BACKEND_ROOT, 'src', 'controllers', file),
      'utf8',
    )
    assert.ok(
      !/handleUnexpectedTaskError/.test(src),
      `${file}: must not import or call handleUnexpectedTaskError — BL-193 scope is tasks.controller only`,
    )
    assert.ok(
      !/\bnext\(\s*err\s*\)/.test(src),
      `${file}: must not introduce next(err) — BL-193 is scoped to tasks.controller only`,
    )
  }
})

// ── 6. BL-189 / BL-190 / BL-191 / BL-192 carry-overs ─────────────────────

test('BL-189 carry-over: tasks.controller still has NO direct prisma import / prisma.* call', () => {
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must remain free of prisma imports',
  )
  assert.ok(
    !/\bprisma\.\w+\(/.test(TASKS_CTRL_SRC),
    'tasks.controller must remain free of direct prisma.* calls',
  )
})

test('BL-190 carry-over: tasks.controller still imports validator helpers', () => {
  assert.ok(
    /import\s*\{[\s\S]*?TaskValidationError[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import TaskValidationError',
  )
  assert.ok(
    /import\s*\{[\s\S]*?validateCreateTaskBody[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import validateCreateTaskBody',
  )
  assert.ok(
    /import\s*\{[\s\S]*?validateUpdateTaskBody[\s\S]*?\}\s*from\s*['"]\.\.\/validators\/tasks\.validator['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import validateUpdateTaskBody',
  )
})

test('BL-191 carry-over: tasks.controller still imports respondError + respondValidationError', () => {
  assert.ok(
    /import\s*\{[\s\S]*?respondError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import respondError',
  )
  assert.ok(
    /import\s*\{[\s\S]*?respondValidationError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import respondValidationError',
  )
})

test('BL-189 carry-over: auth.controller direct-prisma allowlist unchanged', () => {
  assert.ok(
    /ALLOWED_DIRECT_PRISMA\s*=\s*new\s+Set\(\s*\[\s*['"]auth\.controller\.ts['"]\s*\]\s*\)/.test(HARDENING_SRC),
    'ALLOWED_DIRECT_PRISMA must remain { "auth.controller.ts" } only',
  )
})

test('BL-192 carry-over: every controller still has try/catch (BL-193 cleanup did not remove any catch blocks)', () => {
  const controllersDir = path.join(BACKEND_ROOT, 'src', 'controllers')
  const files = fs.readdirSync(controllersDir).filter((f) => f.endsWith('.controller.ts'))
  for (const file of files) {
    const src = fs.readFileSync(path.join(controllersDir, file), 'utf8')
    const tryCount = (src.match(/\btry\s*\{/g) ?? []).length
    const catchCount = (src.match(/\bcatch\s*[(\{]/g) ?? []).length
    assert.ok(
      tryCount > 0 && catchCount > 0,
      `${file}: BL-193 must NOT remove try/catch blocks; found try=${tryCount}, catch=${catchCount}`,
    )
  }
})
