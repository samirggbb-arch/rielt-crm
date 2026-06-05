import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// CONTROLLER-ERROR-ENVELOPE-1 / BL-191 — shared helper contract + adoption
// scope.
//
// Pins:
//   - utils/respond-error.ts ships `respondError` + `respondValidationError`
//     with the exact envelope literals the rest of the project depends on.
//   - tasks.controller.ts adopts the helper for ALL its error responses,
//     while preserving byte-for-byte status codes + message texts.
//   - Wire-format invariants for tasks (validation 400 envelope, semantic
//     400/404 envelopes, per-handler 500 messages) remain locked.
//   - No NEW global error middleware was introduced in this block — the
//     existing catch-all in app.ts:171 is preserved at exactly one
//     four-arg `app.use((err, req, res, next) => …)`.
//   - BL-189 thin-controller invariants and the auth.controller.ts direct
//     prisma allowlist are preserved.
//
// Remaining scope (NOT adopted in BL-191; future blocks):
//   clients.controller.ts, deals.controller.ts, properties.controller.ts,
//   auth.controller.ts, telegram.controller.ts, avito.controller.ts.
//   See comisio-backend-architecture.md Section 13 for the rationale per
//   controller.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const HELPER_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'utils', 'respond-error.ts'),
  'utf8',
)
const TASKS_CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'tasks.controller.ts'),
  'utf8',
)
const APP_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'app.ts'),
  'utf8',
)

// ── 1. Helper file shape ─────────────────────────────────────────────────

test('utils/respond-error.ts exports respondError + respondValidationError', () => {
  assert.ok(
    /export\s+function\s+respondError\s*\(/.test(HELPER_SRC),
    'respondError must be exported',
  )
  assert.ok(
    /export\s+function\s+respondValidationError\s*\(/.test(HELPER_SRC),
    'respondValidationError must be exported',
  )
})

test('respondError default emits bare { error: message } (preserves the most common envelope today)', () => {
  // When the caller omits `opts.code`, the helper must NOT add a code
  // field — that would change the wire format on every controller using
  // the bare `{ error }` envelope (clients/deals/properties/avito/
  // telegram simple errors).
  assert.ok(
    /return res\.status\(status\)\.json\(\s*\{\s*error:\s*message\s*\}\s*\)/.test(HELPER_SRC),
    'respondError default branch must return `{ error: message }` with no extras',
  )
  // When `opts.code` is provided, both fields appear.
  assert.ok(
    /opts\?\.code\s+!==\s+undefined[\s\S]{0,200}return res\.status\(status\)\.json\(\s*\{\s*error:\s*message,\s*code:\s*opts\.code\s*\}\s*\)/.test(HELPER_SRC),
    'respondError opt-in branch must return `{ error: message, code: opts.code }` only when code is provided',
  )
})

test('respondValidationError locks the tasks envelope: 400 + Ошибка валидации + VALIDATION_ERROR + details', () => {
  assert.ok(
    /res\.status\(400\)\.json\(\s*\{\s*error:\s*['"]Ошибка валидации['"]\s*,\s*code:\s*['"]VALIDATION_ERROR['"]\s*,\s*details\s*,?\s*\}\s*\)/.test(HELPER_SRC),
    'respondValidationError must emit exactly { error: "Ошибка валидации", code: "VALIDATION_ERROR", details } at HTTP 400',
  )
})

test('utils/respond-error.ts discipline (no Prisma / no console / no native dialogs)', () => {
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(HELPER_SRC),
    'respond-error must not import prisma — pure response shaping',
  )
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(HELPER_SRC),
    'respond-error must remain console-free',
  )
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(HELPER_SRC),
    'respond-error must not contain native dialogs',
  )
})

// ── 2. tasks.controller adopts the helper for every error path ───────────

test('tasks.controller imports respondError + respondValidationError from utils/respond-error', () => {
  assert.ok(
    /import\s*\{[\s\S]*?respondError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must import respondError from ../utils/respond-error',
  )
  assert.ok(
    /import\s*\{[\s\S]*?respondValidationError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must import respondValidationError from ../utils/respond-error',
  )
})

test('tasks.controller no longer hand-writes res.status(...).json({ error: ... }) for error envelopes', () => {
  // After BL-191 every error path goes through the helper. The only
  // direct `res.status(...).json(...)` permitted is for SUCCESS
  // responses (e.g., res.status(201).json(task)). Pin: zero
  // res.status(NNN).json({ error / { code paths.
  const offenders =
    TASKS_CTRL_SRC.match(/res\.status\(\s*\d+\s*\)\.json\(\s*\{\s*(?:error|code)[^}]*\}\s*\)/g) ?? []
  assert.equal(
    offenders.length,
    0,
    `tasks.controller must not emit hand-written res.status(...).json({ error|code, ... }) any more. Offenders:\n${offenders.join('\n')}`,
  )
})

test('tasks.controller: list/create/update/remove emit the per-handler 500 messages verbatim (BL-191 + BL-193 helper-wrapped)', () => {
  // Pin each 500 message verbatim. Accept EITHER the direct
  // `respondError(res, 500, '<msg>')` call (BL-191 form) OR the
  // helper-wrapped `handleUnexpectedTaskError(res, '<msg>', err)`
  // form introduced in BL-193. Both produce the same 500 envelope
  // and the same logger.error payload.
  for (const message of [
    'Failed to fetch tasks',
    'Failed to create task',
    'Failed to update task',
    'Failed to delete task',
  ]) {
    const direct = new RegExp(`respondError\\(\\s*res\\s*,\\s*500\\s*,\\s*['"]${message}['"]\\s*\\)`)
    const helperWrapped = new RegExp(`handleUnexpectedTaskError\\(\\s*res\\s*,\\s*['"]${message}['"]\\s*,\\s*err\\s*\\)`)
    assert.ok(
      direct.test(TASKS_CTRL_SRC) || helperWrapped.test(TASKS_CTRL_SRC),
      `expected per-handler 500 message "${message}" to be emitted either directly via respondError(res, 500, ...) or wrapped via handleUnexpectedTaskError(res, ..., err)`,
    )
  }
})

test('tasks.controller: TITLE_REQUIRED → respondError(res, 400, "Title required")', () => {
  assert.ok(
    /err\.message === ['"]TITLE_REQUIRED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*400\s*,\s*['"]Title required['"]\s*\)/.test(TASKS_CTRL_SRC),
    'TITLE_REQUIRED path must call respondError(res, 400, "Title required")',
  )
})

test('tasks.controller: DEAL_NOT_OWNED + CLIENT_NOT_OWNED + TASK_NOT_FOUND → respondError(res, 404, "<Entity> not found")', () => {
  assert.ok(
    /err\.message === ['"]DEAL_NOT_OWNED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Deal not found['"]\s*\)/.test(TASKS_CTRL_SRC),
    'DEAL_NOT_OWNED path must call respondError(res, 404, "Deal not found")',
  )
  assert.ok(
    /err\.message === ['"]CLIENT_NOT_OWNED['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Client not found['"]\s*\)/.test(TASKS_CTRL_SRC),
    'CLIENT_NOT_OWNED path must call respondError(res, 404, "Client not found")',
  )
  // TASK_NOT_FOUND appears in BOTH update + remove handlers.
  const taskNotFoundMatches =
    TASKS_CTRL_SRC.match(/err\.message === ['"]TASK_NOT_FOUND['"][\s\S]{0,200}return\s+respondError\(\s*res\s*,\s*404\s*,\s*['"]Task not found['"]\s*\)/g) ?? []
  assert.equal(
    taskNotFoundMatches.length,
    2,
    `TASK_NOT_FOUND → 404 path must appear in both update + remove handlers; found ${taskNotFoundMatches.length}`,
  )
})

test('tasks.controller success responses (201 + 200 + { success: true }) preserved', () => {
  // Success paths must NOT go through respondError — only errors do.
  assert.ok(
    /res\.status\(201\)\.json\(task\)/.test(TASKS_CTRL_SRC),
    'create handler must keep res.status(201).json(task)',
  )
  assert.ok(
    /res\.json\(\s*\{\s*success:\s*true\s*\}\s*\)/.test(TASKS_CTRL_SRC),
    'remove handler must keep res.json({ success: true })',
  )
  assert.ok(
    /res\.json\(tasks\)/.test(TASKS_CTRL_SRC),
    'list handler must keep res.json(tasks)',
  )
})

// ── 3. No NEW global error middleware introduced ─────────────────────────

test('app.ts mounts exactly ONE global error handler (BL-191 + BL-192 compatible)', () => {
  // BL-191 baseline: the inline 4-arg `app.use((err, req, res, next) => …)`
  // catch-all was unchanged and counted as the single global handler.
  // BL-192 formalised that catch-all as the named middleware
  // `errorMiddleware` imported from `./middleware/error.middleware` and
  // mounts it via the call form `app.use(errorMiddleware)`.
  //
  // This pin accepts EITHER form, and asserts exactly one total mount —
  // so app.ts cannot silently grow a second handler in some later block.
  const inline = APP_SRC.match(/app\.use\(\s*\(\s*err\s*:\s*\w[\w\s|<>]*,\s*req\s*:\s*\w[\w\s|<>]*,\s*res\s*:\s*\w[\w\s|<>]*,\s*_?next\s*:/g) ?? []
  const named = APP_SRC.match(/app\.use\(\s*errorMiddleware\s*\)/g) ?? []
  const total = inline.length + named.length
  assert.equal(
    total,
    1,
    `app.ts must mount exactly one global error handler (either inline 4-arg or app.use(errorMiddleware)). Found inline=${inline.length}, named=${named.length}.`,
  )
})

// ── 4. Carry-over guards — BL-189 thin controller + auth allowlist ───────

test('BL-189 carry-over: tasks.controller still has NO direct prisma import / prisma.* call', () => {
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must remain free of prisma imports (BL-189 guard)',
  )
  assert.ok(
    !/\bprisma\.\w+\(/.test(TASKS_CTRL_SRC),
    'tasks.controller must remain free of direct prisma.* calls (BL-189 guard)',
  )
})

test('BL-190 carry-over: tasks.controller still imports TaskValidationError + validateCreateTaskBody + validateUpdateTaskBody', () => {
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

test('Carry-over: auth.controller direct prisma allowlist is unchanged in BL-191', () => {
  const hardeningSrc = fs.readFileSync(
    path.join(BACKEND_ROOT, 'test', 'backend-contract-hardening.contract.test.ts'),
    'utf8',
  )
  // Pin literal: ALLOWED_DIRECT_PRISMA must still be the single-entry
  // { 'auth.controller.ts' } set established at BL-189. BL-191 does not
  // touch this surface.
  assert.ok(
    /ALLOWED_DIRECT_PRISMA\s*=\s*new\s+Set\(\s*\[\s*['"]auth\.controller\.ts['"]\s*\]\s*\)/.test(hardeningSrc),
    'ALLOWED_DIRECT_PRISMA must remain { "auth.controller.ts" } only',
  )
})

// ── 5. Other controllers NOT touched (remaining-scope documentation) ─────

test('Remaining-scope: clients/deals/properties/auth/telegram/avito.controller untouched by BL-191', () => {
  // BL-191 is intentionally scoped to tasks. Pin that NO other controller
  // imports respondError yet — adoption happens in a follow-up block.
  const others = [
    'clients.controller.ts',
    'deals.controller.ts',
    'properties.controller.ts',
    'auth.controller.ts',
    'telegram.controller.ts',
    'avito.controller.ts',
  ]
  const adopted: string[] = []
  for (const file of others) {
    const src = fs.readFileSync(
      path.join(BACKEND_ROOT, 'src', 'controllers', file),
      'utf8',
    )
    if (/from\s+['"]\.\.\/utils\/respond-error['"]/.test(src)) {
      adopted.push(file)
    }
  }
  assert.deepEqual(
    adopted,
    [],
    `BL-191 must not touch other controllers. Found adopters: ${adopted.join(', ')}. Adoption belongs to a follow-up block (CONTROLLER-ERROR-ENVELOPE-1B).`,
  )
})
