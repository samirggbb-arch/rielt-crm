import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-RUNTIME-QUEUE-ADAPTER-1 / BL-198b — contract (source-scan) tests for the
// DB-backed AI job queue adapter. The backend suite has no live DB (same as
// ai-ledger.contract.test.ts), so these lock the structural shape of the Prisma
// operations + the safety invariants. Behavioural math is covered by
// ai-runtime-policy.test.ts.

const ROOT = path.join(__dirname, '..')
const DIR = 'src/services/ai-runtime'

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

const ADAPTER = read(`${DIR}/db-ai-job-adapter.ts`)
const INDEX = read(`${DIR}/index.ts`)
const ERRORS = read(`${DIR}/errors.ts`)
const QUEUE_IFACE = read(`${DIR}/queue-adapter.ts`)

// ── Module surface ────────────────────────────────────────────────────────────

test('all six adapter modules exist', () => {
  for (const f of ['types.ts', 'errors.ts', 'policy.ts', 'queue-adapter.ts', 'db-ai-job-adapter.ts', 'index.ts']) {
    assert.ok(fs.existsSync(path.join(ROOT, DIR, f)), `${DIR}/${f} must exist`)
  }
})

test('index binds a default adapter to the shared prisma singleton', () => {
  assert.match(INDEX, /import prisma from ['"]\.\.\/\.\.\/utils\/prisma['"]/)
  assert.match(INDEX, /export const aiJobQueue\s*=\s*createDbAiJobAdapter\(prisma\)/)
})

test('queue-adapter interface declares the full surface (storage-agnostic for Option C)', () => {
  for (const m of [
    'enqueueAiJob', 'getAiTaskStatus', 'listUserAiJobs', 'cancelAiJob',
    'claimNextAiJob', 'markJobSucceeded', 'markJobFailedOrRetrying', 'markJobExpired',
    'createAiJobAttempt', 'finishAiJobAttempt',
  ]) {
    assert.match(QUEUE_IFACE, new RegExp(`\\b${m}\\s*\\(`), `interface must declare ${m}`)
  }
})

test('db adapter is a factory taking a prisma-like client (DI for tests + Option C)', () => {
  assert.match(ADAPTER, /export function createDbAiJobAdapter\(prisma:\s*PrismaLike\)/)
})

// ── enqueue: idempotent, no charge, no provider ──────────────────────────────

test('enqueueAiJob is idempotent — findUnique(idempotencyKey) then create QUEUED', () => {
  const m = ADAPTER.match(/async function enqueueAiJob[\s\S]*?\n  }/)
  assert.ok(m, 'enqueueAiJob must exist')
  const body = m![0]
  assert.match(body, /findUnique\(\{\s*where:\s*\{\s*idempotencyKey\s*\}\s*\}\)/, 'dedup lookup by idempotencyKey')
  assert.match(body, /deduped:\s*true/, 'existing job returned as deduped')
  assert.match(body, /aiJob\.create\(/, 'creates a job')
  assert.match(body, /status:\s*['"]QUEUED['"]/, 'new job starts QUEUED')
  assert.match(body, /deriveInputHash|input\.inputHash/, 'derives/accepts inputHash')
  assert.match(body, /deriveIdempotencyKey|input\.idempotencyKey/, 'derives/accepts idempotencyKey')
})

// ── ownership enforcement ─────────────────────────────────────────────────────

test('reads enforce ownership via loadOwned (AiJobForbiddenError / AiJobNotFoundError)', () => {
  assert.match(ADAPTER, /function loadOwned[\s\S]*?throw new AiJobNotFoundError/)
  assert.match(ADAPTER, /function loadOwned[\s\S]*?job\.userId !== userId[\s\S]*?throw new AiJobForbiddenError/)
  assert.match(ADAPTER, /async function getAiTaskStatus[\s\S]*?loadOwned\(/)
  assert.match(ADAPTER, /async function cancelAiJob[\s\S]*?loadOwned\(/)
})

test('listUserAiJobs filters strictly by userId and caps the page', () => {
  const m = ADAPTER.match(/async function listUserAiJobs[\s\S]*?\n  }/)
  assert.ok(m)
  assert.match(m![0], /where:\s*\{\s*\n?\s*userId:\s*input\.userId/, 'must filter by userId')
  assert.match(m![0], /Math\.min\(/, 'limit is capped')
})

// ── cancel: queued -> CANCELLED; running -> cancelRequestedAt only ───────────

test('cancelAiJob cancels QUEUED immediately but only flags cancelRequestedAt while RUNNING/RETRYING', () => {
  const m = ADAPTER.match(/async function cancelAiJob[\s\S]*?\n  }/)
  assert.ok(m)
  const body = m![0]
  assert.match(body, /CANCELLABLE_STATUSES\.includes\(job\.status\)[\s\S]*?throw new AiJobAlreadyTerminalError/)
  assert.match(body, /job\.status === ['"]QUEUED['"][\s\S]*?status:\s*['"]CANCELLED['"]/)
  assert.match(body, /cancelRequestedAt:\s*new Date\(\)/)
  // No process is killed — must not pretend to stop a worker (none exists).
  assert.ok(!/kill|SIGTERM|process\.exit|abort/i.test(body), 'cancel must not kill any process')
})

// ── claim: atomic guarded transaction, ordered, ignores future runAfter ──────

test('claimNextAiJob uses a guarded $transaction (ordered findFirst + updateMany)', () => {
  const m = ADAPTER.match(/async function claimNextAiJob[\s\S]*?\n  }/)
  assert.ok(m)
  const body = m![0]
  assert.match(body, /\$transaction\(async \(tx\)/, 'atomic transaction')
  assert.match(body, /findFirst\(/, 'select a candidate')
  assert.match(body, /orderBy:\s*CLAIM_ORDER_BY/, 'priority/runAfter/createdAt ordering')
  assert.match(body, /runAfter:\s*\{\s*lte:\s*now\s*\}/, 'ignores future runAfter')
  assert.match(body, /status:\s*\{\s*in:\s*\[\.\.\.CLAIMABLE_STATUSES\]/, 'only QUEUED/RETRYING')
  assert.match(body, /updateMany\(/, 'guarded conditional claim')
  assert.match(body, /status:\s*['"]RUNNING['"]/, 'claimed job becomes RUNNING')
  assert.match(body, /attemptsCount:\s*\{\s*increment:\s*1\s*\}/, 'attempt counter increments on claim')
  assert.match(body, /claim\.count === 0[\s\S]*?return null/, 'lost race -> null, no throw')
  assert.match(body, /leasedUntil:\s*new Date\(now\.getTime\(\)\s*\+\s*leaseMs\)/, 'sets a lease')
})

// ── transitions: guards + no charge ──────────────────────────────────────────

test('markJobSucceeded only from RUNNING; sets result+finishedAt; clears lease; NO charge', () => {
  const m = ADAPTER.match(/async function markJobSucceeded[\s\S]*?\n  }/)
  assert.ok(m)
  const body = m![0]
  assert.match(body, /job\.status !== ['"]RUNNING['"][\s\S]*?throw new AiJobInvalidTransitionError/)
  assert.match(body, /status:\s*['"]SUCCEEDED['"]/)
  assert.match(body, /finishedAt:\s*now/)
  assert.match(body, /leasedUntil:\s*null/)
  assert.match(body, /lockedBy:\s*null/)
  // charge is BL-198e — adapter must not ASSIGN chargedLedgerId or call spend
  // (an explanatory comment mentioning the field is fine; an assignment is not)
  assert.ok(!/chargedLedgerId\s*:/.test(body), 'markJobSucceeded must not set chargedLedgerId in BL-198b')
  assert.ok(!/spendAiCredits|refundAiCredits/.test(body), 'no ledger call on success in BL-198b')
})

test('markJobFailedOrRetrying schedules RETRYING with backoff or goes terminal FAILED', () => {
  const m = ADAPTER.match(/async function markJobFailedOrRetrying[\s\S]*?\n  }/)
  assert.ok(m)
  const body = m![0]
  assert.match(body, /job\.status !== ['"]RUNNING['"][\s\S]*?throw new AiJobInvalidTransitionError/)
  assert.match(body, /shouldRetry\(input\.retryable,\s*job\.attemptsCount,\s*job\.maxAttempts\)/)
  assert.match(body, /status:\s*['"]RETRYING['"][\s\S]*?runAfter:\s*nextRunAfter\(/)
  assert.match(body, /status:\s*['"]FAILED['"]/)
  assert.match(body, /leasedUntil:\s*null/)
})

test('markJobExpired guards open statuses only', () => {
  const m = ADAPTER.match(/async function markJobExpired[\s\S]*?\n  }/)
  assert.ok(m)
  assert.match(m![0], /updateMany\([\s\S]*?status:\s*\{\s*in:\s*\['QUEUED',\s*'RUNNING',\s*'RETRYING'\]\s*\}[\s\S]*?status:\s*['"]EXPIRED['"]/)
})

test('attempt helpers create RUNNING attempts and finish them', () => {
  assert.match(ADAPTER, /async function createAiJobAttempt[\s\S]*?aiJobAttempt\.create\([\s\S]*?status:\s*['"]RUNNING['"]/)
  assert.match(ADAPTER, /async function finishAiJobAttempt[\s\S]*?aiJobAttempt\.update\(/)
})

// ── Safety: no provider / no ledger / no queue dep / no worker loop ──────────

test('adapter imports no provider/router/cost/gateway and no queue library', () => {
  for (const banned of ['@anthropic-ai/sdk', 'anthropic', 'openai', 'claude.service', 'aiModelRouter', 'aiProviderCost', 'redis', 'ioredis', 'bullmq', 'bull', 'arq']) {
    assert.ok(
      !new RegExp(`from\\s+['"][^'"]*${banned.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[^'"]*['"]`).test(ADAPTER),
      `adapter must not import ${banned}`,
    )
  }
  assert.ok(!/\bfetch\s*\(/.test(ADAPTER), 'no provider HTTP')
  assert.ok(!/setInterval\s*\(|while\s*\(\s*true\s*\)/.test(ADAPTER), 'no worker loop')
})

test('errors module exports the typed adapter errors', () => {
  for (const e of [
    'AiJobNotFoundError', 'AiJobForbiddenError', 'AiJobInvalidInputError',
    'AiJobInvalidTransitionError', 'AiJobAlreadyTerminalError', 'AiJobClaimConflictError',
  ]) {
    assert.match(ERRORS, new RegExp(`export class ${e} extends Error`), `errors.ts must export ${e}`)
  }
})

test('no new dependency added (no queue lib in package.json)', () => {
  const pkg = JSON.parse(read('package.json'))
  const all = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
  for (const name of Object.keys(all)) {
    assert.ok(!/^(redis|ioredis|bull|bullmq|kue|bee-queue|arq|@redis\/.*)$/i.test(name), `no queue dep: ${name}`)
  }
})
