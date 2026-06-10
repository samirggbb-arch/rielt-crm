import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND-ARCHITECTURE-GUARD-2 / BL-211 — final high-level guard tests that
// prevent future agents from undoing the backend refactor foundation.
//
// Tests-only. No runtime changes. Each guard is a source-scan or filesystem
// check; together they form the closure gate for the BL-188..BL-210 backend
// refactor sequence:
//
//   §1  Avito split anti-regression (BL-210 closure)
//   §2  Avito module boundaries (each module owns its surface)
//   §3  Controller → service architecture (no direct Prisma; Avito controller
//        uses barrel)
//   §4  Scheduler architecture (wiring-only)
//   §5  Error handling architecture (errorMiddleware mounted once;
//        respond-error helpers exist; tasks.controller adopted)
//   §6  No accidental security phase (no token-encryption helpers/columns)
//   §7  No accidental queue/AI runtime phase
//   §8  No direct AI provider calls from controllers
//   §9  Prisma/migration sanity
//
// Where a guard is already pinned by an earlier block's dedicated test, the
// duplication here is intentional — this file is the high-level architecture
// gate.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')
const SRC = path.join(BACKEND_ROOT, 'src')

function read(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

function exists(rel: string): boolean {
  return fs.existsSync(path.join(BACKEND_ROOT, rel))
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir).filter((f) => fs.statSync(path.join(dir, f)).isFile())
}

// Read every .ts file under a directory (one level deep — controllers/services
// folders are flat).
function readDirFiles(rel: string): Record<string, string> {
  const dir = path.join(BACKEND_ROOT, rel)
  const out: Record<string, string> = {}
  for (const f of listFiles(dir)) {
    if (f.endsWith('.ts')) out[f] = fs.readFileSync(path.join(dir, f), 'utf8')
  }
  return out
}

// ─── §1. Avito split anti-regression (BL-210 closure) ───────────────────

test('§1 anti-zombie: backend/src/services/avito.service.ts MUST NOT exist (BL-210 deleted the god-object)', () => {
  assert.ok(
    !exists('src/services/avito.service.ts'),
    'avito.service.ts must NOT be reintroduced — the BL-210 cleanup deleted it; the canonical surface is services/avito/index.ts',
  )
})

test('§1 canonical surface: backend/src/services/avito/index.ts MUST exist', () => {
  assert.ok(
    exists('src/services/avito/index.ts'),
    'services/avito/index.ts must exist as the canonical Avito public surface',
  )
})

test('§1 controller canonical import: avito.controller imports from ../services/avito (the barrel)', () => {
  const ctrl = read('src/controllers/avito.controller.ts')
  assert.ok(
    /import\s*\*\s*as\s+avitoService\s+from\s*['"]\.\.\/services\/avito['"]/.test(ctrl),
    'avito.controller.ts must import avitoService from ../services/avito (canonical barrel)',
  )
  assert.ok(
    !/from\s*['"]\.\.\/services\/avito\.service['"]/.test(ctrl),
    'avito.controller.ts must NOT import from ../services/avito.service (file deleted by BL-210)',
  )
})

test('§1 controller must not bypass barrel: no direct imports from services/avito/avito-* internal modules', () => {
  const ctrl = read('src/controllers/avito.controller.ts')
  assert.ok(
    !/from\s*['"]\.\.\/services\/avito\/avito-[^'"]+['"]/.test(ctrl),
    'avito.controller.ts must reach Avito internals through the ../services/avito barrel only — never via per-module paths',
  )
})

test('§1 barrel exports all 11 public Avito surface members', () => {
  const barrel = read('src/services/avito/index.ts')
  const required = [
    'getOAuthConnectUrl',
    'handleOAuthCallback',
    'getAccountStatus',
    'disconnectAccount',
    'importItems',
    'publishProperty',
    'syncPropertyPrice',
    'getPropertyPublication',
    'syncPropertyStats',
    'ingestIncomingMessage',
    'buildFeedXml',
  ]
  for (const name of required) {
    // Accept either a re-export shape `export { X } from ...` or an
    // explicit wrapper `export async function X(...)`.
    const reExport = new RegExp(`export\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`)
    const wrapper = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(
      reExport.test(barrel) || wrapper.test(barrel),
      `services/avito/index.ts must export ${name} (either as re-export or as a wrapper)`,
    )
  }
})

test('§1 barrel is composition-only — no business logic, no I/O', () => {
  const barrel = read('src/services/avito/index.ts')
  // Negative pins. Each banned substring would indicate business logic
  // leaking into the composition layer.
  for (const banned of [
    'sb.from(',
    'supabase()',
    'new URLSearchParams(',
    'crypto.randomBytes',
    'fetch(',
    'isSupabaseConfigured',
    'getSupabaseAdmin',
    'access_token:', // would only appear inside a token UPDATE body
    'AVITO_API',
    'AVITO_OAUTH_URL',
  ]) {
    assert.ok(
      !barrel.includes(banned),
      `services/avito/index.ts must NOT contain "${banned}" — composition-only surface`,
    )
  }
})

test('§1 barrel does NOT redefine token-chain bodies', () => {
  const barrel = read('src/services/avito/index.ts')
  for (const name of ['refreshAccessToken', 'avitoFetch', 'fetchAvitoToken']) {
    const re = new RegExp(`async\\s+function\\s+${name}\\s*\\(`)
    assert.ok(
      !re.test(barrel),
      `${name} body must NOT live in the barrel — lives in avito-token.service.ts`,
    )
  }
})

test('§1 barrel does NOT redefine ingestIncomingMessage / buildFeedXml bodies', () => {
  const barrel = read('src/services/avito/index.ts')
  // These are extracted modules — the barrel only re-exports them.
  assert.ok(
    !/async\s+function\s+ingestIncomingMessage\s*\([^)]*\)\s*:\s*Promise/.test(barrel) &&
      !/async\s+function\s+ingestIncomingMessage\s*\(\s*input/.test(barrel)
      ? true
      : !/onConflict:\s*['"]external_message_id['"]/.test(barrel),
    'barrel must NOT contain the ingestIncomingMessage body (no message-upsert literal) — lives in avito-messages.service.ts',
  )
  assert.ok(
    !barrel.includes('<Ads formatVersion="3"'),
    'barrel must NOT contain the feed XML root literal — lives in avito-feed.service.ts',
  )
})

// ─── §2. Avito module boundaries ────────────────────────────────────────

const AVITO_DIR_REL = 'src/services/avito'
const AVITO_MODULE_FILES: Record<string, string[]> = {
  // module file → required export(s) (function/const names)
  'avito-token.service.ts': ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch'],
  'avito-oauth.service.ts': ['getOAuthConnectUrl', 'handleOAuthCallback'],
  'avito-oauth.config.ts': ['AVITO_OAUTH_URL', 'getClientId', 'getClientSecret', 'getOAuthRedirectUri'],
  'avito-account.service.ts': ['getAccountStatus', 'disconnectAccount', 'requireActiveAccount'],
  'avito-messages.service.ts': ['ingestIncomingMessage'],
  'avito-stats.service.ts': ['syncPropertyStats'],
  'avito-publications.service.ts': ['publishProperty', 'syncPropertyPrice', 'getPropertyPublication'],
  'avito-import.service.ts': ['importItems', 'upsertPublication'],
  'avito-import.mapper.ts': ['propertyTypeFromAvito', 'listingCategoryFromAvito', 'collectImageUrls', 'normalizeAvitoItem'],
  'avito-feed.service.ts': ['buildFeedXml'],
  'avito-xml.utils.ts': ['escapeXml'],
}

test('§2 each Avito module owns its declared exports (positive pins)', () => {
  for (const [file, exports] of Object.entries(AVITO_MODULE_FILES)) {
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of exports) {
      const fnRe = new RegExp(`export\\s+(?:async\\s+)?function\\s+${name}\\s*\\(`)
      const constRe = new RegExp(`export\\s+const\\s+${name}\\b`)
      const typeRe = new RegExp(`export\\s+type\\s+${name}\\b`)
      assert.ok(
        fnRe.test(src) || constRe.test(src) || typeRe.test(src),
        `${file} must export "${name}" (it's the documented home for this surface)`,
      )
    }
  }
})

test('§2 token-chain bodies live ONLY in avito-token.service.ts', () => {
  const owner = 'avito-token.service.ts'
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === owner) continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['fetchAvitoToken', 'refreshAccessToken', 'avitoFetch']) {
      // A function *body* would be declared via `async function NAME(`.
      // Imports (`import { NAME } from ...`) are allowed.
      const bodyRe = new RegExp(`async\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-token.service.ts`,
      )
    }
  }
})

test('§2 OAuth function bodies live ONLY in avito-oauth.service.ts', () => {
  const owner = 'avito-oauth.service.ts'
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === owner) continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['getOAuthConnectUrl', 'handleOAuthCallback']) {
      const bodyRe = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-oauth.service.ts`,
      )
    }
  }
})

test('§2 account function bodies live ONLY in avito-account.service.ts', () => {
  const owner = 'avito-account.service.ts'
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === owner) continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['getAccountStatus', 'disconnectAccount', 'requireActiveAccount']) {
      const bodyRe = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-account.service.ts`,
      )
    }
  }
})

test('§2 ingestIncomingMessage body lives ONLY in avito-messages.service.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-messages.service.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    assert.ok(
      !/export\s+async\s+function\s+ingestIncomingMessage\s*\(/.test(src),
      `${file} must NOT define ingestIncomingMessage — lives in avito-messages.service.ts`,
    )
  }
})

test('§2 syncPropertyStats body lives ONLY in avito-stats.service.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-stats.service.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    assert.ok(
      !/export\s+async\s+function\s+syncPropertyStats\s*\(/.test(src),
      `${file} must NOT define syncPropertyStats — lives in avito-stats.service.ts`,
    )
  }
})

test('§2 publication-flow bodies live ONLY in avito-publications.service.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-publications.service.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['publishProperty', 'syncPropertyPrice', 'getPropertyPublication']) {
      const bodyRe = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-publications.service.ts`,
      )
    }
  }
})

test('§2 importItems / upsertPublication bodies live ONLY in avito-import.service.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-import.service.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['importItems', 'upsertPublication']) {
      const bodyRe = new RegExp(`export\\s+async\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-import.service.ts`,
      )
    }
  }
})

test('§2 import-mapper helpers live ONLY in avito-import.mapper.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-import.mapper.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    for (const name of ['propertyTypeFromAvito', 'listingCategoryFromAvito', 'collectImageUrls', 'normalizeAvitoItem']) {
      const bodyRe = new RegExp(`export\\s+function\\s+${name}\\s*\\(`)
      assert.ok(
        !bodyRe.test(src),
        `${file} must NOT define ${name} — lives in avito-import.mapper.ts`,
      )
    }
  }
})

test('§2 buildFeedXml body lives ONLY in avito-feed.service.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-feed.service.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    assert.ok(
      !/export\s+async\s+function\s+buildFeedXml\s*\(/.test(src),
      `${file} must NOT define buildFeedXml — lives in avito-feed.service.ts`,
    )
  }
})

test('§2 escapeXml body lives ONLY in avito-xml.utils.ts', () => {
  for (const file of Object.keys(AVITO_MODULE_FILES)) {
    if (file === 'avito-xml.utils.ts') continue
    const src = read(path.join(AVITO_DIR_REL, file))
    assert.ok(
      !/export\s+function\s+escapeXml\s*\(/.test(src),
      `${file} must NOT define escapeXml — lives in avito-xml.utils.ts`,
    )
  }
})

// ─── §3. Controller → service architecture ──────────────────────────────

const CONTROLLERS = readDirFiles('src/controllers')
// Documented allowlist (BL-189 carry; only auth controller may import
// prisma directly — same set used by backend-contract-hardening tests).
const PRISMA_ALLOWLIST = new Set(['auth.controller.ts'])

test('§3 controllers must not import @prisma/client directly', () => {
  const offenders: string[] = []
  for (const [file, src] of Object.entries(CONTROLLERS)) {
    if (/from\s+['"]@prisma\/client['"]/.test(src)) offenders.push(file)
  }
  assert.equal(
    offenders.length,
    0,
    `controllers must never import @prisma/client. Found: ${offenders.join(', ')}`,
  )
})

test('§3 controllers must not import utils/prisma except the documented allowlist', () => {
  const offenders: string[] = []
  for (const [file, src] of Object.entries(CONTROLLERS)) {
    const hasPrisma = /from\s+['"][^'"]*utils\/prisma['"]/.test(src) || /from\s+['"]\.\.\/utils\/prisma['"]/.test(src)
    if (hasPrisma && !PRISMA_ALLOWLIST.has(file)) offenders.push(file)
  }
  assert.equal(
    offenders.length,
    0,
    `controllers must not import utils/prisma. Allowlist: ${[...PRISMA_ALLOWLIST].join(', ')}. Offenders: ${offenders.join(', ')}`,
  )
})

test('§3 avito.controller does NOT reach into Avito per-module paths', () => {
  const ctrl = read('src/controllers/avito.controller.ts')
  // Bypassing the barrel for any avito-*.service / avito-*.mapper /
  // avito-*.utils / avito-*.config is forbidden.
  const directRe = /from\s+['"]\.\.\/services\/avito\/avito-[^'"]+['"]/g
  const matches = ctrl.match(directRe) ?? []
  assert.equal(
    matches.length,
    0,
    `avito.controller.ts must use the ../services/avito barrel exclusively. Direct imports found: ${matches.join(', ')}`,
  )
})

// ─── §4. Scheduler architecture (wiring-only) ───────────────────────────

test('§4 scheduler.ts is wiring-only: imports cron + scheduler-service jobs', () => {
  const sched = read('src/scheduler.ts')
  assert.ok(
    /from\s+['"]node-cron['"]/.test(sched),
    'scheduler.ts must import cron from node-cron',
  )
  assert.ok(
    /from\s+['"]\.\/services\/scheduler\.service['"]/.test(sched),
    'scheduler.ts must import job functions from ./services/scheduler.service',
  )
})

test('§4 scheduler.ts must not import prisma, utils/prisma, or @prisma/client', () => {
  const sched = read('src/scheduler.ts')
  for (const banned of ['utils/prisma', '@prisma/client']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[\\^$.*+?()|[\]{}/]/g, '\\$&')}['"]`).test(sched),
      `scheduler.ts must NOT import ${banned} — Prisma access lives in services/scheduler.service.ts`,
    )
  }
})

test('§4 scheduler.ts must not import telegram.service directly', () => {
  const sched = read('src/scheduler.ts')
  assert.ok(
    !/from\s+['"][^'"]*telegram\.service['"]/.test(sched),
    'scheduler.ts must NOT import telegram.service — that is invoked from inside the extracted scheduler-service jobs',
  )
})

test('§4 scheduler.ts must not perform Prisma model calls directly', () => {
  const sched = read('src/scheduler.ts')
  for (const banned of ['dealShowing.findMany', 'client.findMany', 'property.findMany']) {
    assert.ok(
      !sched.includes(banned),
      `scheduler.ts must NOT call ${banned} — Prisma access lives in services/scheduler.service.ts`,
    )
  }
})

test('§4 cron schedule literals preserved: 0 * * * *, 0 10 * * *, 0 9 * * *', () => {
  const sched = read('src/scheduler.ts')
  for (const literal of ["'0 * * * *'", "'0 10 * * *'", "'0 9 * * *'"]) {
    assert.ok(
      sched.includes(literal),
      `scheduler.ts must keep cron literal ${literal}`,
    )
  }
})

// ─── §5. Error handling architecture ────────────────────────────────────

test('§5 backend/src/middleware/error.middleware.ts exists', () => {
  assert.ok(
    exists('src/middleware/error.middleware.ts'),
    'BL-192 errorMiddleware module must remain in middleware/error.middleware.ts',
  )
})

test('§5 app.ts imports + mounts errorMiddleware exactly once (BL-192 carry)', () => {
  const app = read('src/app.ts')
  // Import must be there.
  assert.ok(
    /import\s*\{\s*errorMiddleware\s*\}\s*from\s*['"]\.\/middleware\/error\.middleware['"]/.test(app),
    'app.ts must import { errorMiddleware } from ./middleware/error.middleware',
  )
  // app.use(errorMiddleware) must appear exactly once.
  const mounts = app.match(/app\.use\(\s*errorMiddleware\s*\)/g) ?? []
  assert.equal(
    mounts.length,
    1,
    `app.use(errorMiddleware) must be mounted exactly once. Found ${mounts.length}.`,
  )
})

test('§5 app.ts has no inline 4-arg error middleware (BL-192 invariant)', () => {
  const app = read('src/app.ts')
  // The 4-arg signature `(err, req, res, next)` only exists in error
  // middlewares; the BL-192 design moved this into a named middleware.
  assert.ok(
    !/app\.use\(\s*\(\s*err\s*,\s*req\s*,\s*res\s*,\s*next\s*\)/.test(app),
    'app.ts must NOT contain inline 4-arg `app.use((err, req, res, next))` — use the named errorMiddleware',
  )
})

test('§5 respond-error helper module exists (BL-191 carry)', () => {
  assert.ok(
    exists('src/utils/respond-error.ts'),
    'BL-191 respond-error module must remain in utils/respond-error.ts',
  )
})

test('§5 tasks.controller adopts respondError + respondValidationError (BL-191/BL-193 carry)', () => {
  const tasks = read('src/controllers/tasks.controller.ts')
  assert.ok(
    /respondError\s*\(/.test(tasks),
    'tasks.controller.ts must call respondError(...)',
  )
  assert.ok(
    /respondValidationError\s*\(/.test(tasks),
    'tasks.controller.ts must call respondValidationError(...)',
  )
})

// ─── §6. No accidental security phase ───────────────────────────────────

const TOKEN_ENCRYPT_HELPERS = [
  'encryptAccessToken',
  'decryptAccessToken',
  'encryptRefreshToken',
  'decryptRefreshToken',
  'encryptToken',
  'decryptToken',
  'tokenCipher',
  'AVITO_TOKEN_ENCRYPT',
] as const

const TOKEN_ENCRYPT_COLUMNS = [
  'access_token_encrypted',
  'refresh_token_encrypted',
  'token_cipher',
  'token_kms_id',
  'token_dek_id',
] as const

function walkTs(dir: string): string[] {
  const out: string[] = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkTs(full))
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(full)
  }
  return out
}

test('§6 no token-encryption helpers introduced anywhere under backend/src', () => {
  const offenders: { file: string; banned: string }[] = []
  for (const file of walkTs(SRC)) {
    const src = fs.readFileSync(file, 'utf8')
    for (const banned of TOKEN_ENCRYPT_HELPERS) {
      if (new RegExp(`\\b${banned}\\b`).test(src)) offenders.push({ file: path.relative(BACKEND_ROOT, file), banned })
    }
  }
  assert.equal(
    offenders.length,
    0,
    `AVITO-TOKEN-ENCRYPT-AT-REST-1 stays planning-only. Offenders: ${offenders.map((o) => `${o.file}: ${o.banned}`).join('; ')}`,
  )
})

test('§6 no token-encryption columns introduced in Prisma migrations', () => {
  const migDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  if (!fs.existsSync(migDir)) return
  for (const entry of fs.readdirSync(migDir)) {
    const sqlPath = path.join(migDir, entry, 'migration.sql')
    if (!fs.existsSync(sqlPath)) continue
    const sql = fs.readFileSync(sqlPath, 'utf8')
    for (const banned of TOKEN_ENCRYPT_COLUMNS) {
      assert.ok(
        !new RegExp(`\\b${banned}\\b`).test(sql),
        `migration ${entry} must not introduce "${banned}" — AVITO-TOKEN-ENCRYPT-AT-REST-1 is deferred`,
      )
    }
  }
})

test('§6 no argon2/bcrypt migration for API keys introduced in this block', () => {
  // The API key hash algorithm is not changed in this block. Pin that
  // no migration adds an "api_key_argon2"/"api_key_bcrypt" column.
  const migDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  if (!fs.existsSync(migDir)) return
  for (const entry of fs.readdirSync(migDir)) {
    const sqlPath = path.join(migDir, entry, 'migration.sql')
    if (!fs.existsSync(sqlPath)) continue
    const sql = fs.readFileSync(sqlPath, 'utf8').toLowerCase()
    for (const banned of ['api_key_argon2', 'api_key_bcrypt', 'apikey_cipher', 'api_key_cipher']) {
      assert.ok(
        !sql.includes(banned),
        `migration ${entry} must not introduce ${banned} — API key hash algorithm is unchanged in this block`,
      )
    }
  }
})

// ─── §7. No accidental queue / AI runtime phase ─────────────────────────

const QUEUE_LIBS = [
  'redis',
  'ioredis',
  'bull',
  'bullmq',
  'kue',
  'bee-queue',
  'arq',
  '@redis/',
] as const

test('§7 no queue / Redis / Arq imports anywhere under backend/src', () => {
  const offenders: { file: string; lib: string }[] = []
  for (const file of walkTs(SRC)) {
    const src = fs.readFileSync(file, 'utf8')
    for (const lib of QUEUE_LIBS) {
      const re = new RegExp(`from\\s+['"]${lib.replace(/[\\^$.*+?()|[\]{}]/g, '\\$&')}['"]`)
      if (re.test(src)) offenders.push({ file: path.relative(BACKEND_ROOT, file), lib })
    }
  }
  assert.equal(
    offenders.length,
    0,
    `BL-198 queue plan stays planning-only. Offenders: ${offenders.map((o) => `${o.file}: ${o.lib}`).join('; ')}`,
  )
})

test('§7 no workers/ directory introduced under backend/src', () => {
  // If a workers/ directory already exists at the time this test lands,
  // the assertion below would surface it — flag it for owner review.
  assert.ok(
    !fs.existsSync(path.join(SRC, 'workers')),
    'backend/src/workers must not exist yet — AI Runtime / queue phase is owner-gated (BL-198)',
  )
})

test('§7 no runAiTask / promptRegistry / schemaRegistry implementations introduced', () => {
  // NOTE (BL-198b): `getAiTaskStatus` was removed from this ban — it is now a
  // legitimate function of the AI Runtime queue adapter (services/ai-runtime/).
  // The adapter's safety is enforced by the dedicated §7b guard below.
  // `runAiTask` (the unified sync/async interface) + the prompt/schema
  // registries belong to LATER, owner-gated blocks and stay forbidden here.
  const offenders: { file: string; symbol: string }[] = []
  for (const file of walkTs(SRC)) {
    const src = fs.readFileSync(file, 'utf8')
    for (const symbol of ['runAiTask', 'promptRegistry', 'schemaRegistry']) {
      // We only flag definitions, not references — `function` / `const`
      // declarations.
      if (new RegExp(`(?:function|const)\\s+${symbol}\\b`).test(src)) {
        offenders.push({ file: path.relative(BACKEND_ROOT, file), symbol })
      }
    }
  }
  assert.equal(
    offenders.length,
    0,
    `runAiTask / prompt-registry / schema-registry stay planning-only. Offenders: ${offenders.map((o) => `${o.file}: ${o.symbol}`).join('; ')}`,
  )
})

// ─── §7b. AI Runtime queue adapter (BL-198b) is allowed, but stays adapter-only ─
// The adapter directory may exist and expose the queue surface, but it must NOT
// call AI providers / the EU gateway, must NOT write the credit ledger, must NOT
// run a worker loop, and must NOT import a queue library. (The worker loop +
// provider calls + ledger charge land in later, owner-gated blocks BL-198c/e.)

const AI_RUNTIME_DIR = path.join(SRC, 'services', 'ai-runtime')

test('§7b AI Runtime adapter directory exists (queue adapter is allowed)', () => {
  assert.ok(
    fs.existsSync(AI_RUNTIME_DIR),
    'backend/src/services/ai-runtime/ should exist after AI-RUNTIME-QUEUE-ADAPTER-1',
  )
})

test('§7b ai-runtime makes NO AI provider / EU-gateway calls (except the weekly_report runner delegating to claude.service)', () => {
  const bannedImports = [
    '@anthropic-ai/sdk', 'anthropic', 'openai',
    './claude.service', '../claude.service',
    'aiModelRouter', 'aiProviderCost',
  ]
  for (const file of walkTs(AI_RUNTIME_DIR)) {
    // The weekly_report runner (WEEKLY-REPORT-RUNNER-1) is the ONE sanctioned
    // provider-delegation site — it MAY import claude.service (asserted in §7f).
    // Every other provider SDK / router / cost import stays banned even there, and
    // it still makes no direct fetch / gateway call (it delegates to claude.service).
    const isRunner = path.basename(file) === 'weekly-report-runner.ts'
    const src = fs.readFileSync(file, 'utf8')
    const rel = path.relative(BACKEND_ROOT, file)
    for (const imp of bannedImports) {
      if (isRunner && imp.includes('claude.service')) continue
      assert.ok(
        !new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
        `${rel} must not import a provider/router/cost surface (${imp})`,
      )
    }
    // No raw provider HTTP / gateway anywhere in ai-runtime — the runner delegates.
    assert.ok(!/\bfetch\s*\(/.test(src), `${rel} must not call fetch() — provider HTTP lives in claude.service`)
    assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), `${rel} must not touch the EU gateway directly`)
  }
})

test('§7b ai-runtime (excl. billing.ts) does NOT write the credit ledger — billing.ts is the sole charge site (BL-198e)', () => {
  const bannedLedger = ['spendAiCredits', 'refundAiCredits', 'grantMonthlyCredits', 'grantPurchasedCredits', 'updateLedgerProviderUsage']
  for (const file of walkTs(AI_RUNTIME_DIR)) {
    // billing.ts (BL-198e) is the ONE sanctioned place that charges + latches
    // chargedLedgerId; asserted separately in §7d. Every other module stays
    // charge-free.
    if (path.basename(file) === 'billing.ts') continue
    const src = fs.readFileSync(file, 'utf8')
    const rel = path.relative(BACKEND_ROOT, file)
    for (const fn of bannedLedger) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not call ${fn}() — only billing.ts may charge`)
    }
    // chargedLedgerId must be set ONLY by billing.ts (the latch).
    assert.ok(!/chargedLedgerId\s*:/.test(src), `${rel} must not set chargedLedgerId — only billing.ts latches it`)
  }
})

test('§7b adapter modules (excl. worker-skeleton) run NO timer/loop', () => {
  // Only the env-gated worker skeleton (BL-198c) may use a stoppable setInterval;
  // every other ai-runtime module stays loop-free. while(true) is banned EVERYWHERE.
  for (const file of walkTs(AI_RUNTIME_DIR)) {
    const src = fs.readFileSync(file, 'utf8')
    const rel = path.relative(BACKEND_ROOT, file)
    const isWorker = path.basename(file) === 'worker-skeleton.ts'
    if (!isWorker) {
      assert.ok(!/\bsetInterval\s*\(/.test(src), `${rel} must not setInterval — only worker-skeleton.ts may`)
    }
    assert.ok(!/while\s*\(\s*true\s*\)/.test(src), `${rel} must not while(true) — no unbounded loops`)
  }
})

// ─── §7c. AI Runtime worker SKELETON (BL-198c) is allowed, env-gated, stoppable ─
// The worker skeleton may exist and may poll, but ONLY when env-enabled, must be
// stoppable (clearInterval), must call no provider / write no ledger (already
// covered dir-wide by §7b), and must run no unbounded loop.

const WORKER_FILE = path.join(AI_RUNTIME_DIR, 'worker-skeleton.ts')

test('§7c worker skeleton exists in services/ai-runtime (NOT a broad workers/ dir)', () => {
  assert.ok(fs.existsSync(WORKER_FILE), 'worker-skeleton.ts should exist after BL-198c')
  // The blanket ban on a top-level backend/src/workers/ directory still holds
  // (asserted separately in §7) — the worker lives beside the adapter instead.
  assert.ok(!fs.existsSync(path.join(SRC, 'workers')), 'no broad workers/ directory')
})

test('§7c worker is env-gated (default off) and its setInterval is stoppable', () => {
  const src = fs.readFileSync(WORKER_FILE, 'utf8')
  assert.ok(/isAiRuntimeWorkerEnabled\s*\(/.test(src), 'worker must consult isAiRuntimeWorkerEnabled()')
  // setInterval must be paired with a clearInterval (stop lifecycle).
  assert.ok(/\bsetInterval\s*\(/.test(src), 'worker may poll via setInterval')
  assert.ok(/\bclearInterval\s*\(/.test(src), 'worker must clearInterval on stop (stoppable)')
  assert.ok(!/while\s*\(\s*true\s*\)/.test(src), 'no while(true)')
  // start() must early-return when disabled (no interval created while off).
  assert.ok(/if\s*\(\s*!enabled\s*\)/.test(src), 'start() must early-return when disabled')
})

test('§7c worker makes NO provider/EU-gateway/fetch and writes NO ledger', () => {
  const src = fs.readFileSync(WORKER_FILE, 'utf8')
  for (const banned of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
      `worker must not import ${banned}`,
    )
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'worker must not call fetch()')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), 'worker must not touch the EU gateway')
  for (const fn of ['spendAiCredits', 'refundAiCredits', 'grantMonthlyCredits', 'grantPurchasedCredits']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `worker must not call ${fn}() — no charging in BL-198c`)
  }
  assert.ok(!/chargedLedgerId\s*:/.test(src), 'worker must not set chargedLedgerId')
})

// ─── §7d. AI Runtime billing layer (BL-198e) is the SOLE charge site ────────────
// billing.ts may charge (spendAiCredits/refund) + latch chargedLedgerId, but it
// must make NO provider/EU-gateway call, must correlate the ledger to ai_job, and
// must use the guarded exactly-once latch. No other ai-runtime module — and not
// the Job API controller/routes — may charge.

const BILLING_FILE = path.join(AI_RUNTIME_DIR, 'billing.ts')

test('§7d billing.ts exists, charges via spendAiCredits, and latches chargedLedgerId exactly-once', () => {
  assert.ok(fs.existsSync(BILLING_FILE), 'billing.ts should exist after BL-198e')
  const src = fs.readFileSync(BILLING_FILE, 'utf8')
  assert.ok(/\bspendAiCredits\s*\(/.test(src), 'billing must charge via spendAiCredits')
  assert.ok(/chargedLedgerId/.test(src), 'billing must latch chargedLedgerId')
  // Exactly-once: the latch update is guarded on chargedLedgerId: null.
  assert.ok(/chargedLedgerId:\s*null/.test(src), 'billing latch must guard on chargedLedgerId: null')
  // Ledger correlation to the job.
  assert.ok(/relatedEntityType[\s\S]{0,60}ai_job|ai_job[\s\S]{0,60}relatedEntity/.test(src), 'billing must correlate ledger to ai_job')
})

test('§7d billing.ts makes NO provider / EU-gateway / fetch call', () => {
  const src = fs.readFileSync(BILLING_FILE, 'utf8')
  for (const banned of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
      `billing must not import ${banned}`,
    )
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'billing must not call fetch()')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), 'billing must not touch the EU gateway')
})

test('§7d adapter/queue-interface never charge; worker only delegates via the billing finalizer', () => {
  // Adapter + queue interface: no charging at all.
  for (const other of ['db-ai-job-adapter.ts', 'queue-adapter.ts']) {
    const src = fs.readFileSync(path.join(AI_RUNTIME_DIR, other), 'utf8')
    for (const fn of ['chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'spendAiCredits', 'refundAiCredits']) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${other} must not call ${fn}() — only billing charges`)
    }
  }
  // Worker (WEEKLY-REPORT-RUNNER-1): may invoke the billing finalizer
  // (maybeChargeAiJobOnSuccess) AFTER success, but must NEVER spend/refund directly
  // or set the charge latch — the actual ledger write stays inside billing.ts.
  const worker = fs.readFileSync(WORKER_FILE, 'utf8')
  assert.ok(!/\bspendAiCredits\s*\(/.test(worker), 'worker must not spend directly — billing owns the ledger write')
  assert.ok(!/\brefundAiCredits\s*\(/.test(worker), 'worker must not refund directly')
  assert.ok(!/chargedLedgerId\s*:/.test(worker), 'worker must not set the charge latch')
  // AI-PROVIDER-COST-LEDGER-1: the worker forwards provider cost to the billing
  // finalizer (infra metadata), but never writes the ledger itself.
  assert.ok(/providerCostUsd/.test(worker), 'worker must forward providerCostUsd into the billing finalizer')
  assert.ok(!/aiUsageLedger\s*\./.test(worker), 'worker must not touch the ledger table — billing owns the write')
})

// ─── §7e. AI Insights cache (BL-198k) — lazy/cached; a read never generates ─────
// insights.ts may read/write the ai_insights cache, but a read must NOT call a
// provider/EU-gateway, must NOT charge/write the ledger, must NOT enqueue a job,
// and must NOT boot the worker (generation is an explicit, deferred action). Its
// DTO must not leak internal/secret fields.

const INSIGHTS_FILE = path.join(AI_RUNTIME_DIR, 'insights.ts')

test('§7e insights.ts is read/cache only — no provider, no ledger, no enqueue, no worker boot', () => {
  assert.ok(fs.existsSync(INSIGHTS_FILE), 'insights.ts should exist after BL-198k')
  const src = fs.readFileSync(INSIGHTS_FILE, 'utf8')
  for (const banned of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
      `insights must not import ${banned}`,
    )
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'insights must not call fetch()')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), 'insights must not touch the EU gateway')
  for (const fn of ['spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `insights read/cache must not call ${fn}() — reads never charge`)
  }
  for (const fn of ['enqueueAiJob', 'startAiRuntimeWorker', 'maybeStartAiRuntimeWorker', 'createAiRuntimeWorker']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `insights must not ${fn}() — generation is explicit + deferred`)
  }
})

test('§7e AiInsightDto does not expose internal/secret fields', () => {
  const src = fs.readFileSync(INSIGHTS_FILE, 'utf8')
  const dtoBlock = src.match(/export interface AiInsightDto \{([\s\S]*?)\n\}/)
  assert.ok(dtoBlock, 'AiInsightDto interface must exist')
  for (const leak of ['sourceHash', 'idempotencyKey', 'lockedBy', 'inputHash', 'chargedLedgerId', 'leasedUntil']) {
    assert.ok(!new RegExp(`\\b${leak}\\b`).test(dtoBlock![1]), `AiInsightDto must not expose ${leak}`)
  }
})

// ─── §7f. weekly_report runner (WEEKLY-REPORT-RUNNER-1) is the SOLE provider site ─
// The runner may delegate to claude.service (provider), write the insight cache,
// and return a result — but it must NOT charge/spend/latch (that is the worker's
// post-success finalizer), must NOT call the gateway/fetch directly, and must use
// COUNT aggregates only (no findMany / raw CRM rows). It is the only ai-runtime
// file that imports claude.service.

const RUNNER_FILE = path.join(AI_RUNTIME_DIR, 'tasks', 'weekly-report-runner.ts')

test('§7f runner exists, delegates to claude.service, and is the only ai-runtime provider site', () => {
  assert.ok(fs.existsSync(RUNNER_FILE), 'weekly-report-runner.ts should exist after WEEKLY-REPORT-RUNNER-1')
  const src = fs.readFileSync(RUNNER_FILE, 'utf8')
  assert.ok(/from\s+['"][^'"]*claude\.service['"]/.test(src), 'runner delegates the provider call to claude.service')
  assert.ok(/requestClaudeJson/.test(src), 'runner uses the shared requestClaudeJson transport (no duplicated HMAC/client)')
  // No OTHER ai-runtime module may import claude.service.
  for (const file of walkTs(AI_RUNTIME_DIR)) {
    if (path.basename(file) === 'weekly-report-runner.ts') continue
    const s = fs.readFileSync(file, 'utf8')
    assert.ok(!/from\s+['"][^'"]*claude\.service['"]/.test(s), `${path.relative(BACKEND_ROOT, file)} must not import claude.service — only the runner may`)
  }
})

test('§7f runner does NOT charge/spend/latch and does NOT call gateway/fetch directly', () => {
  const src = fs.readFileSync(RUNNER_FILE, 'utf8')
  for (const fn of ['spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `runner must not call ${fn}() — charging is the worker's post-success finalizer`)
  }
  assert.ok(!/chargedLedgerId\s*:/.test(src), 'runner must not set the charge latch')
  assert.ok(!/\bfetch\s*\(/.test(src), 'runner must not call fetch() directly — delegates to claude.service')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), 'runner must not assemble the gateway request itself')
})

test('§7f runner calls the provider budget guard BEFORE the provider call (KILL-SWITCH-1)', () => {
  const src = fs.readFileSync(RUNNER_FILE, 'utf8')
  const budgetAt = src.indexOf('assertProviderBudgetAvailable()')
  const providerAt = src.indexOf('requestClaudeJson({')
  assert.ok(budgetAt > -1, 'runner must CALL the provider budget guard')
  assert.ok(providerAt > -1 && budgetAt < providerAt, 'budget guard must be invoked before the provider call')
})

test('§7f runner builds context from COUNT aggregates only (no findMany / raw CRM rows / PII)', () => {
  const src = fs.readFileSync(RUNNER_FILE, 'utf8')
  assert.ok(/\.count\s*\(/.test(src), 'runner must use count() aggregates')
  for (const banned of ['findMany', 'findFirst', '.notes', '.phone', '.email', '.fullName']) {
    assert.ok(!new RegExp(banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(src), `runner must not read ${banned} into the prompt — counts only`)
  }
})

test('§7f runner hardens provider output parsing but NEVER logs/returns the raw provider text (OUTPUT-HARDENING-1)', () => {
  const src = fs.readFileSync(RUNNER_FILE, 'utf8')
  // Tolerant extractor + strict parser are in use (dependency-free, in the runner).
  assert.ok(/parseWeeklyReportProviderOutput\s*\(/.test(src), 'runner must use the tolerant strict parser')
  assert.ok(/function extractJsonObjectFromModelOutput\b/.test(src), 'runner must define the tolerant JSON extractor')
  // No logger call may reference the raw provider text (rawText / res.text) — only
  // safe reason tokens are logged.
  for (const line of src.split('\n')) {
    if (/\blogger\s*\.\s*(error|warn|info|debug)\s*\(/.test(line)) {
      assert.ok(!/\brawText\b|res\.text/.test(line), `runner must not log raw provider output: ${line.trim().slice(0, 80)}`)
    }
  }
  // The sanitized job result must not carry the raw provider text.
  const resultBlock = src.match(/return\s*\{\s*\n\s*ok:\s*true[\s\S]*?\n\s*\}/)
  if (resultBlock) assert.ok(!/\brawText\b|res\.text/.test(resultBlock[0]), 'success result must not include raw provider output')
})

// ─── §7g. AI Runtime worker BOOT wiring (WORKER-BOOT-WIRING-1) — default-off ─────
// app.ts is the ONLY place allowed to wire the worker into boot, via
// maybeStartAiRuntimeWorker() (self-gating, default-off) + stopAiRuntimeWorker()
// in the shutdown handler. The boot file must itself make NO provider/charge call
// and run NO direct worker loop — it only delegates to the gated start/stop.

test('§7g app.ts wires the AI worker boot (maybeStart on startup, stop on shutdown)', () => {
  const app = read('src/app.ts')
  assert.ok(/\bmaybeStartAiRuntimeWorker\s*\(/.test(app), 'app.ts must start the worker via maybeStartAiRuntimeWorker()')
  assert.ok(/\bstopAiRuntimeWorker\s*\(/.test(app), 'app.ts must stop the worker on shutdown')
  // Stop must live inside the graceful-shutdown handler (alongside server.close + signals).
  assert.ok(/server\.close/.test(app) && /SIGTERM/.test(app) && /SIGINT/.test(app), 'graceful shutdown handler exists')
})

test('§7g app.ts boot makes NO provider/charge call and runs no direct worker loop', () => {
  const app = read('src/app.ts')
  for (const banned of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(app),
      `app.ts must not import ${banned}`,
    )
  }
  for (const fn of ['spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'runOneAiRuntimeTick', 'createAiRuntimeWorker', 'startAiRuntimeWorker']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(app), `app.ts must not call ${fn}() — boot only delegates to maybeStart/stop`)
  }
  assert.ok(!/\bfetch\s*\(/.test(app), 'app.ts must not call fetch()')
  assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(app), 'app.ts must not touch the EU gateway')
  assert.ok(!/\bsetInterval\s*\(/.test(app), 'app.ts must run no direct worker loop — the worker owns its interval')
  assert.ok(!/while\s*\(\s*true\s*\)/.test(app), 'no while(true) in boot')
})

// ─── §8. No direct AI provider calls from controllers ───────────────────

test('§8 controllers must not import AI provider SDKs or AI-router/cost services directly', () => {
  const banned = [
    '@anthropic-ai/sdk', 'anthropic',
    'openai',
    'aiModelRouter', 'aiProviderCost',
    'claude.service',
  ]
  const offenders: { file: string; importPath: string }[] = []
  for (const [file, src] of Object.entries(CONTROLLERS)) {
    for (const lib of banned) {
      const re = new RegExp(`from\\s+['"][^'"]*${lib.replace(/[\\^$.*+?()|[\]{}/.\-]/g, '\\$&')}['"]`)
      if (re.test(src)) offenders.push({ file, importPath: lib })
    }
  }
  assert.equal(
    offenders.length,
    0,
    `Controllers must not import AI provider SDKs or aiModelRouter/aiProviderCost/claude.service directly — must go through services. Offenders: ${offenders.map((o) => `${o.file}: ${o.importPath}`).join('; ')}`,
  )
})

// ─── §8b. AI job API surface (BL-198d) is allowed, but stays thin ───────────────
// The /api/ai/jobs controller + route may exist over the BL-198b adapter, but it
// must: be gated by AI_RUNTIME_ENABLED (return 503 when off), make NO provider /
// EU-gateway calls, write NO ledger / set NO chargedLedgerId, and NOT start the
// worker runtime. Charging + provider execution are later owner-gated blocks.

const AI_JOBS_CONTROLLER_FILE = path.join(SRC, 'controllers', 'ai-jobs.controller.ts')
const AI_JOBS_ROUTE_FILE = path.join(SRC, 'routes', 'ai.routes.ts')

test('§8b AI job API controller exists and is gated by AI_RUNTIME_ENABLED', () => {
  assert.ok(fs.existsSync(AI_JOBS_CONTROLLER_FILE), 'ai-jobs.controller.ts should exist after BL-198d')
  const src = fs.readFileSync(AI_JOBS_CONTROLLER_FILE, 'utf8')
  // The runtime gate must consult isAiRuntimeEnabled() and emit the typed code.
  assert.ok(/isAiRuntimeEnabled\s*\(/.test(src), 'controller must consult isAiRuntimeEnabled()')
  assert.ok(/AI_RUNTIME_DISABLED/.test(src), 'controller must emit the AI_RUNTIME_DISABLED code')
  assert.ok(/\b503\b/.test(src), 'disabled runtime must map to 503')
  // The gate must be applied to the jobs routes (every /jobs route wired through it).
  const route = fs.readFileSync(AI_JOBS_ROUTE_FILE, 'utf8')
  const jobsRouteLines = route.split('\n').filter((l) => /router\.(post|get|delete)\(\s*'\/jobs/.test(l))
  assert.ok(jobsRouteLines.length >= 4, 'all four /jobs routes must be registered')
  for (const line of jobsRouteLines) {
    assert.ok(/requireAiRuntimeEnabled/.test(line), `jobs route must apply the runtime gate: ${line.trim()}`)
  }
})

test('§8b AI job API makes NO provider / EU-gateway calls', () => {
  const bannedImports = [
    '@anthropic-ai/sdk', 'anthropic', 'openai',
    './claude.service', '../claude.service', '../services/claude.service',
    'aiModelRouter', 'aiProviderCost',
  ]
  for (const file of [AI_JOBS_CONTROLLER_FILE, AI_JOBS_ROUTE_FILE]) {
    const src = fs.readFileSync(file, 'utf8')
    const rel = path.relative(BACKEND_ROOT, file)
    for (const imp of bannedImports) {
      assert.ok(
        !new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
        `${rel} must not import a provider/router/cost surface (${imp}) — BL-198d makes no provider calls`,
      )
    }
    assert.ok(!/\bfetch\s*\(/.test(src), `${rel} must not call fetch() — no provider HTTP in BL-198d`)
    assert.ok(!/AI_GATEWAY_URL|computeGatewaySignature/.test(src), `${rel} must not touch the EU gateway`)
  }
})

test('§8b AI job API writes NO ledger and does NOT start the worker runtime', () => {
  const bannedLedger = ['spendAiCredits', 'refundAiCredits', 'grantMonthlyCredits', 'grantPurchasedCredits']
  const bannedWorker = ['startAiRuntimeWorker', 'maybeStartAiRuntimeWorker', 'createAiRuntimeWorker', 'runOneAiRuntimeTick']
  for (const file of [AI_JOBS_CONTROLLER_FILE, AI_JOBS_ROUTE_FILE]) {
    const src = fs.readFileSync(file, 'utf8')
    const rel = path.relative(BACKEND_ROOT, file)
    for (const fn of bannedLedger) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not call ${fn}() — no charging in BL-198d`)
    }
    assert.ok(!/chargedLedgerId\s*:/.test(src), `${rel} must not set chargedLedgerId — charging is BL-198e`)
    for (const fn of bannedWorker) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not ${fn}() — API does not boot the worker runtime`)
    }
    // No queue/redis library may sneak in via the API surface.
    for (const lib of ['bullmq', 'ioredis', '\\bredis\\b', 'arq']) {
      assert.ok(
        !new RegExp(`from\\s+['"][^'"]*${lib}[^'"]*['"]`).test(src),
        `${rel} must not import a queue/redis library (${lib})`,
      )
    }
  }
})

// ─── §8c. Dashboard AI insight READ controller (WIDGET-1) stays read-only ───────
// The cached weekly_report read controller may read the insight cache, but it must
// NOT enqueue a job, charge/spend, call a provider, or boot the worker. (Generation
// stays the gated POST /api/ai/jobs path — covered by §8b.) Full widget contract:
// dashboard-weekly-report-widget.contract.test.ts.

test('§8c dashboard insight read controller is read-only — no enqueue/charge/provider/worker', () => {
  const file = path.join(SRC, 'controllers', 'ai-insights.controller.ts')
  assert.ok(fs.existsSync(file), 'ai-insights.controller.ts should exist after WIDGET-1')
  const src = fs.readFileSync(file, 'utf8')
  assert.ok(/getAiInsightReadState\s*\(/.test(src), 'reads via getAiInsightReadState')
  for (const fn of ['enqueueAiJob', 'spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'markAiInsightGenerating', 'startAiRuntimeWorker', 'maybeStartAiRuntimeWorker']) {
    assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `read controller must not call ${fn}()`)
  }
  for (const imp of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
      `read controller must not import ${imp}`,
    )
  }
  assert.ok(!/\bfetch\s*\(/.test(src), 'read controller must not call fetch()')
  assert.ok(!/chargedLedgerId\s*:/.test(src), 'read controller must not set the charge latch')
})

// ─── §8d. Admin AI Runtime surface (ADMIN-VISIBILITY-1) is observe-only ─────────
// The admin AI controller + service give read views + two guarded controls
// (cancel via the adapter; retry = guarded re-queue of a terminal UNCHARGED
// failure). They must NOT import a provider, NOT charge/spend, and NOT enqueue a
// NEW job. Full contract: admin-ai-runtime.contract.test.ts.

test('§8d admin AI controller + service make no provider / charge / enqueue call', () => {
  for (const rel of ['controllers/admin-ai.controller.ts', 'services/adminAiRuntime.service.ts']) {
    const file = path.join(SRC, rel)
    assert.ok(fs.existsSync(file), `${rel} should exist after ADMIN-VISIBILITY-1`)
    const src = fs.readFileSync(file, 'utf8')
    for (const imp of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost']) {
      assert.ok(
        !new RegExp(`from\\s+['"][^'"]*${imp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(src),
        `${rel} must not import ${imp}`,
      )
    }
    for (const fn of ['spendAiCredits', 'refundAiCredits', 'chargeAiJobOnSuccess', 'maybeChargeAiJobOnSuccess', 'enqueueAiJob', 'requestClaudeJson']) {
      assert.ok(!new RegExp(`\\b${fn}\\s*\\(`).test(src), `${rel} must not call ${fn}()`)
    }
    assert.ok(!/\bfetch\s*\(/.test(src), `${rel} must not call fetch()`)
  }
})

// ─── §9. Prisma / migration sanity ──────────────────────────────────────

test('§9 schema.prisma does NOT introduce a model whose name contains "Encrypt" or "Cipher"', () => {
  const schemaPath = path.join(BACKEND_ROOT, 'prisma', 'schema.prisma')
  if (!fs.existsSync(schemaPath)) return
  const schema = fs.readFileSync(schemaPath, 'utf8')
  // Best-effort guard: catch obvious encryption-related model/field
  // additions. AVITO-TOKEN-ENCRYPT-AT-REST-1 will rework this guard when
  // it lands; until then any encrypt/cipher-flavoured surface is an
  // unplanned addition.
  for (const banned of ['encryptedToken', 'tokenCipher', 'cipherText']) {
    assert.ok(
      !new RegExp(`\\b${banned}\\b`).test(schema),
      `schema.prisma must not introduce ${banned} — security phase is owner-gated`,
    )
  }
})

test('§9 controllers do not contain Prisma model calls (sweep)', () => {
  // The model surface (`prisma.<model>.findMany|create|update|delete|...`)
  // is the canonical fingerprint of a controller doing direct Prisma
  // work. Allowed only in PRISMA_ALLOWLIST.
  const offenders: { file: string; call: string }[] = []
  const callRe = /\bprisma\.[a-zA-Z_]+\.(?:findMany|findFirst|findUnique|create|update|delete|upsert|count|aggregate)\s*\(/g
  for (const [file, src] of Object.entries(CONTROLLERS)) {
    if (PRISMA_ALLOWLIST.has(file)) continue
    const matches = src.match(callRe) ?? []
    for (const m of matches) offenders.push({ file, call: m })
  }
  assert.equal(
    offenders.length,
    0,
    `Controllers (outside the documented allowlist ${[...PRISMA_ALLOWLIST].join(', ')}) must not call Prisma directly. Offenders: ${offenders.map((o) => `${o.file}: ${o.call}`).join('; ')}`,
  )
})
