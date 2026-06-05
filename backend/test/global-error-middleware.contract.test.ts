import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// GLOBAL-ERROR-MIDDLEWARE-1 / BL-192 — defensive global error middleware
// contract tests.
//
// Pins:
//   - backend/src/middleware/error.middleware.ts exists and exports
//     `errorMiddleware` as a named function with the 4-arg Express
//     signature (err, req, res, next);
//   - app.ts imports `errorMiddleware` from that file;
//   - app.ts mounts `errorMiddleware` exactly once, AFTER static + SPA
//     fallback so it sees errors from every route;
//   - app.ts does NOT keep a second inline 4-arg `app.use(...)` catch-all
//     (only the named-middleware mount is allowed);
//   - the middleware short-circuits to next(err) when res.headersSent;
//   - the middleware logs structured fields (message/stack/url/method)
//     to the project's winston `logger`;
//   - the middleware uses respondError (BL-191 helper) — no
//     hand-written res.status/json drift;
//   - the middleware does NOT include the stack trace in the response
//     body (logs only);
//   - the middleware does NOT add a `code` field (preserving the
//     existing bare `{ error: message }` 500 envelope);
//   - BL-191 carry-overs: tasks.controller still uses respondError /
//     respondValidationError; utils/respond-error.ts unchanged.
//   - BL-189 carry-over: auth.controller direct-prisma allowlist
//     unchanged.
//   - No controller try/catch removed in BL-192.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const MIDDLEWARE_PATH = path.join(BACKEND_ROOT, 'src', 'middleware', 'error.middleware.ts')
const APP_SRC = fs.readFileSync(path.join(BACKEND_ROOT, 'src', 'app.ts'), 'utf8')
const TASKS_CTRL_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'src', 'controllers', 'tasks.controller.ts'),
  'utf8',
)
const HARDENING_SRC = fs.readFileSync(
  path.join(BACKEND_ROOT, 'test', 'backend-contract-hardening.contract.test.ts'),
  'utf8',
)

// ── 1. Middleware file shape ──────────────────────────────────────────────

test('middleware/error.middleware.ts exists', () => {
  assert.ok(fs.existsSync(MIDDLEWARE_PATH), 'backend/src/middleware/error.middleware.ts must exist')
})

const MIDDLEWARE_SRC = fs.readFileSync(MIDDLEWARE_PATH, 'utf8')

test('error.middleware.ts exports `errorMiddleware` as a named 4-arg function', () => {
  assert.ok(
    /export\s+function\s+errorMiddleware\s*\(\s*err\s*:\s*\w[\w\s|<>]*,\s*req\s*:\s*\w[\w\s|<>]*,\s*res\s*:\s*\w[\w\s|<>]*,\s*\w+\s*:/.test(MIDDLEWARE_SRC),
    'errorMiddleware must be exported as `function errorMiddleware(err, req, res, next)` with type annotations on all four parameters',
  )
})

test('errorMiddleware imports respondError from utils/respond-error (BL-191 reuse)', () => {
  assert.ok(
    /import\s*\{[^}]*respondError[^}]*\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(MIDDLEWARE_SRC),
    'middleware must import respondError from ../utils/respond-error to reuse BL-191 helper',
  )
})

test('errorMiddleware imports logger from utils/logger (preserves current logging behaviour)', () => {
  assert.ok(
    /import\s*\{\s*logger\s*\}\s*from\s*['"]\.\.\/utils\/logger['"]/.test(MIDDLEWARE_SRC),
    'middleware must import the project logger so winston transports keep capturing errors',
  )
})

// ── 2. Middleware behaviour invariants ────────────────────────────────────

test('errorMiddleware logs structured { message, stack, url, method } via logger.error', () => {
  assert.ok(
    /logger\.error\(\s*\{\s*message\s*:\s*err\.message\s*,\s*stack\s*:\s*err\.stack\s*,\s*url\s*:\s*req\.url\s*,\s*method\s*:\s*req\.method\s*,?\s*\}\s*\)/.test(MIDDLEWARE_SRC),
    'middleware must keep the exact `logger.error({ message, stack, url, method })` call shape from the inline app.ts catch-all',
  )
})

test('errorMiddleware delegates to next(err) when res.headersSent (defensive)', () => {
  assert.ok(
    /if\s*\(\s*res\.headersSent\s*\)\s*\{\s*return\s+next\(err\)\s*;?\s*\}/.test(MIDDLEWARE_SRC),
    'middleware must short-circuit to next(err) when headers were already sent (prevents double-send crashes)',
  )
})

test('errorMiddleware emits the 500 envelope via respondError(res, 500, "Внутренняя ошибка сервера")', () => {
  assert.ok(
    /respondError\(\s*res\s*,\s*500\s*,\s*['"]Внутренняя ошибка сервера['"]\s*\)/.test(MIDDLEWARE_SRC),
    'middleware must call respondError(res, 500, "Внутренняя ошибка сервера") — byte-for-byte same JSON as the previous inline catch-all',
  )
})

test('errorMiddleware does NOT emit a `code` field on the 500 envelope (preserves bare `{ error }` shape)', () => {
  // The previous catch-all emitted bare `{ error: 'Внутренняя ошибка сервера' }`
  // with no `code`. BL-192 must not silently introduce a `code` field —
  // that would change the wire format consumed by clients.
  assert.ok(
    !/respondError\(\s*res\s*,\s*500\s*,[\s\S]{0,200}\{\s*code\s*:/.test(MIDDLEWARE_SRC),
    'middleware must not pass `{ code }` to respondError on the 500 path',
  )
})

test('errorMiddleware does NOT leak err.stack into the HTTP response body', () => {
  // err.stack must appear ONLY in the logger.error payload, never in
  // res.json / respondError arguments. Strip the logger call before
  // scanning the rest of the file for any other err.stack reference.
  const withoutLogger = MIDDLEWARE_SRC.replace(/logger\.error\([\s\S]*?\)\s*\n/, '')
  assert.ok(
    !/err\.stack/.test(withoutLogger),
    'err.stack must not appear outside the logger call — never expose stack to the client',
  )
})

test('errorMiddleware discipline (no Prisma / no console / no native dialogs)', () => {
  assert.ok(
    !/from\s+['"][^'"]*\/prisma['"]/.test(MIDDLEWARE_SRC),
    'middleware must not import prisma — pure response shaping',
  )
  assert.ok(
    !/(^|[^.\w])console\.(log|warn|error|debug|info)\s*\(/m.test(MIDDLEWARE_SRC),
    'middleware must remain console-free (uses winston logger)',
  )
  assert.ok(
    !/window\.(confirm|prompt|alert)\s*\(/.test(MIDDLEWARE_SRC),
    'middleware must not contain native dialogs',
  )
})

// ── 3. app.ts wiring invariants ───────────────────────────────────────────

test('app.ts imports errorMiddleware from ./middleware/error.middleware', () => {
  assert.ok(
    /import\s*\{\s*errorMiddleware\s*\}\s*from\s*['"]\.\/middleware\/error\.middleware['"]/.test(APP_SRC),
    'app.ts must import errorMiddleware from ./middleware/error.middleware',
  )
})

test('app.ts mounts errorMiddleware exactly once', () => {
  const mounts = APP_SRC.match(/app\.use\(\s*errorMiddleware\s*\)/g) ?? []
  assert.equal(mounts.length, 1, `app.ts must mount errorMiddleware exactly once, found ${mounts.length}`)
})

test('app.ts no longer contains an inline 4-arg `app.use((err, req, res, next))` catch-all', () => {
  // BL-191 baseline pinned one inline 4-arg catch-all; BL-192 moves it
  // into the named middleware. Pin that no inline form remains —
  // otherwise we'd have two competing global handlers.
  const inline = APP_SRC.match(/app\.use\(\s*\(\s*err\s*:\s*\w[\w\s|<>]*,\s*req\s*:\s*\w[\w\s|<>]*,\s*res\s*:\s*\w[\w\s|<>]*,\s*_?next\s*:/g) ?? []
  assert.equal(
    inline.length,
    0,
    `app.ts must not retain an inline 4-arg catch-all alongside errorMiddleware. Found ${inline.length}.`,
  )
})

test('app.ts mounts errorMiddleware AFTER the SPA / static fallback (must be last)', () => {
  // `app.get(/^(?!\/api).*/, …)` is the SPA fallback that handles every
  // non-API GET. The error middleware must come after it so it can catch
  // errors from every prior route + middleware.
  const fallbackIdx = APP_SRC.search(/app\.get\(\s*\/\^\(\?!\\\/api\)/)
  const errorMiddlewareIdx = APP_SRC.search(/app\.use\(\s*errorMiddleware\s*\)/)
  assert.ok(fallbackIdx >= 0, 'SPA fallback `app.get(/^(?!\\/api)…)` must remain in app.ts')
  assert.ok(errorMiddlewareIdx >= 0, 'app.use(errorMiddleware) mount must exist in app.ts')
  assert.ok(
    errorMiddlewareIdx > fallbackIdx,
    'app.use(errorMiddleware) must be placed after the SPA fallback so it sees errors from every route',
  )
})

test('app.ts no longer imports Request/Response/NextFunction (now unused after BL-192)', () => {
  // After moving the inline catch-all out of app.ts, these type imports
  // are no longer used. Cleaning them up keeps the lint surface tight
  // and is the only allowed knock-on edit per the BL-192 prompt.
  assert.ok(
    !/from\s+['"]express['"][\s\S]{0,200}type\s+Request|from\s+['"]express['"][\s\S]{0,200}type\s+Response|from\s+['"]express['"][\s\S]{0,200}type\s+NextFunction/.test(APP_SRC),
    'app.ts must drop the now-unused `type Request/Response/NextFunction` import from express',
  )
})

// ── 4. Carry-over invariants — BL-189 / BL-190 / BL-191 ───────────────────

test('BL-191 carry-over: tasks.controller still uses respondError + respondValidationError', () => {
  assert.ok(
    /import\s*\{[\s\S]*?respondError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import respondError (BL-191)',
  )
  assert.ok(
    /import\s*\{[\s\S]*?respondValidationError[\s\S]*?\}\s*from\s*['"]\.\.\/utils\/respond-error['"]/.test(TASKS_CTRL_SRC),
    'tasks.controller must continue to import respondValidationError (BL-191)',
  )
  // BL-191 pinned a direct `respondError(res, 500, 'Failed to fetch tasks')`
  // call. BL-193 introduced a local helper `handleUnexpectedTaskError`
  // that wraps the same logger + respondError pair, so the literal call
  // now lives inside the helper body and the list handler calls the
  // helper instead. Accept either form — both produce byte-for-byte
  // identical 500 envelopes.
  const direct = /respondError\(\s*res\s*,\s*500\s*,\s*['"]Failed to fetch tasks['"]\s*\)/
  const helperWrapped = /handleUnexpectedTaskError\(\s*res\s*,\s*['"]Failed to fetch tasks['"]\s*,\s*err\s*\)/
  assert.ok(
    direct.test(TASKS_CTRL_SRC) || helperWrapped.test(TASKS_CTRL_SRC),
    'tasks.controller list handler must still emit the "Failed to fetch tasks" 500 (BL-191 envelope; BL-193 helper-wrapped form accepted)',
  )
})

test('BL-189 carry-over: auth.controller direct-prisma allowlist unchanged', () => {
  assert.ok(
    /ALLOWED_DIRECT_PRISMA\s*=\s*new\s+Set\(\s*\[\s*['"]auth\.controller\.ts['"]\s*\]\s*\)/.test(HARDENING_SRC),
    'ALLOWED_DIRECT_PRISMA must remain { "auth.controller.ts" } only',
  )
})

// ── 5. Block scope — no controller try/catch removed ──────────────────────

test('No controller try/catch removed in BL-192 (defensive-only block)', () => {
  // Pin that every controller file still contains at least one try {…} catch.
  // BL-193 (ERROR-CATCH-CLEANUP-1) will remove duplicate try/catch in the
  // future. BL-192 must NOT touch them.
  const controllersDir = path.join(BACKEND_ROOT, 'src', 'controllers')
  const files = fs.readdirSync(controllersDir).filter((f) => f.endsWith('.controller.ts'))
  for (const file of files) {
    const src = fs.readFileSync(path.join(controllersDir, file), 'utf8')
    const tryCount = (src.match(/\btry\s*\{/g) ?? []).length
    // `catch` may appear as `catch (err) {` OR as parameter-less `catch {`
    // (ES2019 optional-catch-binding). Match either form.
    const catchCount = (src.match(/\bcatch\s*[(\{]/g) ?? []).length
    assert.ok(
      tryCount > 0 && catchCount > 0,
      `${file}: BL-192 must not remove controller try/catch — found try=${tryCount}, catch=${catchCount}`,
    )
  }
})
