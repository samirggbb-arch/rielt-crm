import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'
import {
  TaskValidationError,
  validateCreateTaskBody,
  validateUpdateTaskBody,
} from '../src/validators/tasks.validator'

// ─────────────────────────────────────────────────────────────────────────────
// TASKS-VALIDATOR-EXTRACT-1 / BL-190 — validator behavior + source-scan
// tests.
//
// The validator wraps existing `CreateTaskSchema` / `UpdateTaskSchema` from
// `validators/schemas.ts`. It must:
//   - return the Zod-normalized body on success (same shape that used to be
//     produced by the schemas.validate() middleware before BL-190);
//   - throw `TaskValidationError` carrying the Zod issue messages on
//     failure, so the controller can emit the same 400 envelope the
//     middleware used to emit:
//       { error: 'Ошибка валидации', code: 'VALIDATION_ERROR', details }
//
// This file pins both behaviors:
//   - the success normalization (trimming, default priority, optional/
//     nullable handling, status enum allowlist);
//   - the failure path (TaskValidationError instance + message array
//     content).
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const VALIDATOR_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'validators', 'tasks.validator.ts'),
  'utf8',
)

// ── 1. validateCreateTaskBody: success path ───────────────────────────────

test('validateCreateTaskBody: minimal valid body (title only) → normalized result with default priority="medium"', () => {
  const body = validateCreateTaskBody({ title: 'Call back' })
  assert.equal(body.title, 'Call back')
  assert.equal(body.priority, 'medium')
})

test('validateCreateTaskBody: trims title (Zod schema .trim())', () => {
  const body = validateCreateTaskBody({ title: '  trimmed task  ' })
  assert.equal(body.title, 'trimmed task')
})

test('validateCreateTaskBody: preserves clientId / dealId / description / dueAt when present', () => {
  const body = validateCreateTaskBody({
    title: 'Full task',
    description: 'Some notes',
    priority: 'high',
    dueAt: '2026-06-01T09:00:00',
    dealId: 'deal-xyz',
    clientId: 'client-abc',
  })
  assert.equal(body.title, 'Full task')
  assert.equal(body.description, 'Some notes')
  assert.equal(body.priority, 'high')
  assert.equal(body.dueAt, '2026-06-01T09:00:00')
  assert.equal(body.dealId, 'deal-xyz')
  assert.equal(body.clientId, 'client-abc')
})

test('validateCreateTaskBody: accepts null dealId / clientId / description / dueAt', () => {
  const body = validateCreateTaskBody({
    title: 'Loose task',
    dealId: null,
    clientId: null,
    description: null,
    dueAt: null,
  })
  assert.equal(body.dealId, null)
  assert.equal(body.clientId, null)
  assert.equal(body.description, null)
  assert.equal(body.dueAt, null)
})

test('validateCreateTaskBody: silently strips unknown fields (Zod object default behavior — pinned regression guard)', () => {
  const body = validateCreateTaskBody({
    title: 'Task',
    reminderAt: '2026-06-02T08:00:00',
    extraDebugField: true,
  }) as Record<string, unknown>
  assert.equal(body['reminderAt'], undefined)
  assert.equal(body['extraDebugField'], undefined)
})

test('validateCreateTaskBody: accepts every documented priority enum value', () => {
  for (const priority of ['low', 'medium', 'high'] as const) {
    const body = validateCreateTaskBody({ title: 'T', priority })
    assert.equal(body.priority, priority)
  }
})

// ── 2. validateCreateTaskBody: failure path ───────────────────────────────

test('validateCreateTaskBody: missing title throws TaskValidationError', () => {
  let caught: unknown
  try {
    validateCreateTaskBody({})
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError, 'expected TaskValidationError')
  assert.ok(Array.isArray((caught as TaskValidationError).details))
  assert.ok((caught as TaskValidationError).details.length >= 1, 'details must contain at least one Zod message')
})

test('validateCreateTaskBody: empty title triggers "Название обязательно" Zod message', () => {
  let caught: unknown
  try {
    validateCreateTaskBody({ title: '' })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
  const detail = (caught as TaskValidationError).details.join('\n')
  assert.ok(
    /Название обязательно/.test(detail),
    `expected the Russian "Название обязательно" message in details — got: ${detail}`,
  )
})

test('validateCreateTaskBody: invalid priority enum throws TaskValidationError', () => {
  let caught: unknown
  try {
    validateCreateTaskBody({ title: 'T', priority: 'urgent' })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError, 'invalid priority must throw TaskValidationError')
})

test('validateCreateTaskBody: title over 500 chars rejected', () => {
  let caught: unknown
  try {
    validateCreateTaskBody({ title: 'x'.repeat(501) })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
})

test('validateCreateTaskBody: description over 2000 chars rejected', () => {
  let caught: unknown
  try {
    validateCreateTaskBody({ title: 'T', description: 'y'.repeat(2001) })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
})

// ── 3. validateUpdateTaskBody: success path ───────────────────────────────

test('validateUpdateTaskBody: accepts partial updates (single field)', () => {
  assert.deepEqual(validateUpdateTaskBody({ status: 'done' }), { status: 'done' })
  assert.deepEqual(validateUpdateTaskBody({ title: 'Renamed' }), { title: 'Renamed' })
  assert.deepEqual(validateUpdateTaskBody({ priority: 'high' }), { priority: 'high' })
})

test('validateUpdateTaskBody: accepts every status enum value', () => {
  for (const status of ['open', 'in_progress', 'done', 'cancelled'] as const) {
    const body = validateUpdateTaskBody({ status })
    assert.equal(body.status, status)
  }
})

test('validateUpdateTaskBody: accepts null description / dueAt (field-clearing)', () => {
  const body = validateUpdateTaskBody({ description: null, dueAt: null })
  assert.equal(body.description, null)
  assert.equal(body.dueAt, null)
})

test('validateUpdateTaskBody: silently strips unknown fields (Zod default)', () => {
  const body = validateUpdateTaskBody({
    status: 'in_progress',
    reminderAt: '2026-06-02T08:00:00',
    extraDebugField: true,
  }) as Record<string, unknown>
  assert.equal(body['reminderAt'], undefined)
  assert.equal(body['extraDebugField'], undefined)
})

// ── 4. validateUpdateTaskBody: failure path ───────────────────────────────

test('validateUpdateTaskBody: unknown status throws TaskValidationError', () => {
  let caught: unknown
  try {
    validateUpdateTaskBody({ status: 'pending' })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
})

test('validateUpdateTaskBody: empty title throws TaskValidationError', () => {
  let caught: unknown
  try {
    validateUpdateTaskBody({ title: '' })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
})

test('validateUpdateTaskBody: invalid priority throws TaskValidationError', () => {
  let caught: unknown
  try {
    validateUpdateTaskBody({ priority: 'urgent' })
  } catch (err) {
    caught = err
  }
  assert.ok(caught instanceof TaskValidationError)
})

// ── 5. TaskValidationError shape ──────────────────────────────────────────

test('TaskValidationError: exposes details: string[] and message="VALIDATION_ERROR"', () => {
  const err = new TaskValidationError(['a', 'b'])
  assert.equal(err.message, 'VALIDATION_ERROR')
  assert.equal(err.name, 'TaskValidationError')
  assert.deepEqual(err.details, ['a', 'b'])
  assert.ok(err instanceof Error, 'TaskValidationError must extend Error')
})

// ── 6. Source-scan invariants ─────────────────────────────────────────────

test('validators/tasks.validator.ts: re-uses CreateTaskSchema + UpdateTaskSchema from schemas.ts (no duplicate schema)', () => {
  assert.ok(
    /import\s*\{[\s\S]*?CreateTaskSchema[\s\S]*?\}\s*from\s*['"]\.\/schemas['"]/.test(VALIDATOR_SRC),
    'tasks.validator must import CreateTaskSchema from ./schemas',
  )
  assert.ok(
    /import\s*\{[\s\S]*?UpdateTaskSchema[\s\S]*?\}\s*from\s*['"]\.\/schemas['"]/.test(VALIDATOR_SRC),
    'tasks.validator must import UpdateTaskSchema from ./schemas',
  )
  // The validator must not redefine its own z.object(...) — that would
  // diverge from the shared schemas and silently change accepted input.
  assert.ok(
    !/z\.object\(/.test(VALIDATOR_SRC),
    'tasks.validator must not define its own z.object(...) — schemas live in schemas.ts',
  )
})

test('validators/tasks.validator.ts: exports validateCreateTaskBody, validateUpdateTaskBody, TaskValidationError', () => {
  assert.ok(
    /export\s+function\s+validateCreateTaskBody\(/.test(VALIDATOR_SRC),
    'validateCreateTaskBody must be exported',
  )
  assert.ok(
    /export\s+function\s+validateUpdateTaskBody\(/.test(VALIDATOR_SRC),
    'validateUpdateTaskBody must be exported',
  )
  assert.ok(
    /export\s+class\s+TaskValidationError\s+extends\s+Error/.test(VALIDATOR_SRC),
    'TaskValidationError must be exported and extend Error',
  )
})

test('validators/tasks.validator.ts: discipline (no console / no native dialogs / no prisma)', () => {
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(VALIDATOR_SRC),
    'tasks.validator must remain console-free',
  )
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(VALIDATOR_SRC),
    'tasks.validator must not contain native dialogs',
  )
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(VALIDATOR_SRC),
    'tasks.validator must not import prisma — validation is shape-only',
  )
})
