import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// ─────────────────────────────────────────────────────────────────────────────
// AI-RUNTIME-SCHEMA-1 / BL-198a — schema foundation for the DB-backed AI job
// queue (Option B in ai-workspace/plans/ai-runtime-queue-readiness-plan-1.md).
//
// Schema-only. No worker, no API, no provider calls, no ledger runtime wiring
// exist yet (those are BL-198b..j). These are source-scan tests (the project's
// backend test suite has no live DB, same as ai-ledger.contract.test.ts):
// they read prisma/schema.prisma + the new migration and lock the structural
// contract of `ai_jobs` / `ai_job_attempts` + the two enums, and verify the
// change is purely additive and leaves AiUsageLedger untouched.
// ─────────────────────────────────────────────────────────────────────────────

const BACKEND_ROOT = path.join(__dirname, '..')

function read(rel: string): string {
  return fs.readFileSync(path.join(BACKEND_ROOT, rel), 'utf8')
}

const SCHEMA = read('prisma/schema.prisma')

/** Extract a single `model X { … }` or `enum X { … }` block body. */
function block(kind: 'model' | 'enum', name: string): string {
  const re = new RegExp(`${kind}\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`, 'm')
  const m = SCHEMA.match(re)
  assert.ok(m, `${kind} ${name} must exist in schema.prisma`)
  return m![1]
}

// ── §1 Enums exist with the exact value sets ─────────────────────────────────

test('§1 enum AiJobStatus has the 7 lifecycle values', () => {
  const body = block('enum', 'AiJobStatus')
  for (const v of ['QUEUED', 'RUNNING', 'RETRYING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'EXPIRED']) {
    assert.match(body, new RegExp(`\\b${v}\\b`), `AiJobStatus must include ${v}`)
  }
})

test('§1 enum AiJobAttemptStatus has the 4 attempt values', () => {
  const body = block('enum', 'AiJobAttemptStatus')
  for (const v of ['RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED']) {
    assert.match(body, new RegExp(`\\b${v}\\b`), `AiJobAttemptStatus must include ${v}`)
  }
  // Attempt status must NOT carry job-level-only states
  for (const v of ['QUEUED', 'RETRYING', 'EXPIRED']) {
    assert.ok(!new RegExp(`\\b${v}\\b`).test(body), `AiJobAttemptStatus must not include job-only ${v}`)
  }
})

// ── §2 AiJob model — all MVP fields + mapping + defaults ──────────────────────

test('§2 AiJob maps to ai_jobs and has all MVP fields', () => {
  const body = block('model', 'AiJob')
  assert.match(SCHEMA, /@@map\("ai_jobs"\)/, 'AiJob must @@map("ai_jobs")')
  const required = [
    'id', 'userId', 'taskType', 'status', 'inputHash', 'idempotencyKey',
    'payload', 'result', 'errorCode', 'errorMessage', 'attemptsCount',
    'maxAttempts', 'priority', 'runAfter', 'leasedUntil', 'lockedBy',
    'startedAt', 'finishedAt', 'cancelledAt', 'cancelRequestedAt', 'expiredAt',
    'chargedLedgerId', 'createdAt', 'updatedAt',
  ]
  for (const f of required) {
    assert.match(body, new RegExp(`(^|\\n)\\s*${f}\\s`), `AiJob must declare field ${f}`)
  }
})

test('§2 AiJob status is enum-backed AiJobStatus defaulting QUEUED', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /status\s+AiJobStatus\s+@default\(QUEUED\)/)
})

test('§2 AiJob numeric/time defaults match the plan', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /attemptsCount\s+Int\s+@default\(0\)/)
  assert.match(body, /maxAttempts\s+Int\s+@default\(3\)/)
  assert.match(body, /priority\s+Int\s+@default\(0\)/)
  assert.match(body, /runAfter\s+DateTime\s+@default\(now\(\)\)/)
  assert.match(body, /createdAt\s+DateTime\s+@default\(now\(\)\)/)
  assert.match(body, /updatedAt\s+DateTime\s+@updatedAt/)
})

test('§2 AiJob payload/result are Json (sanitized), inputHash required', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /payload\s+Json\?/, 'payload must be nullable Json')
  assert.match(body, /result\s+Json\?/, 'result must be nullable Json')
  assert.match(body, /inputHash\s+String(\s|$)/, 'inputHash must be a required String')
})

test('§2 AiJob.idempotencyKey is @unique (exactly-once execution)', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /idempotencyKey\s+String\s+@unique/)
})

test('§2 AiJob.chargedLedgerId is a plain nullable String (NOT a relation)', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /chargedLedgerId\s+String\?/)
  // must not turn it into a relation to the ledger
  assert.ok(!/chargedLedger\s+\w+\s+@relation/.test(body), 'chargedLedgerId must not be a relation')
})

// ── §3 AiJob indexes support the worker + listing + correlation queries ──────

test('§3 AiJob has worker-claim, lease, list, taskType and ledger-correlation indexes', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /@@index\(\[status,\s*runAfter,\s*priority,\s*createdAt\]\)/, 'worker-claim index')
  assert.match(body, /@@index\(\[status,\s*leasedUntil\]\)/, 'stale-lease index')
  assert.match(body, /@@index\(\[userId,\s*createdAt\]\)/, 'user list index')
  assert.match(body, /@@index\(\[taskType,\s*createdAt\]\)/, 'taskType filter index')
  assert.match(body, /@@index\(\[chargedLedgerId\]\)/, 'ledger correlation index')
})

// ── §4 AiJob relation to User (FK + cascade) + User back-ref ─────────────────

test('§4 AiJob relates to User with onDelete: Cascade; User has aiJobs back-ref', () => {
  const body = block('model', 'AiJob')
  assert.match(body, /user\s+User\s+@relation\(fields:\s*\[userId\],\s*references:\s*\[id\],\s*onDelete:\s*Cascade\)/)
  const userBody = block('model', 'User')
  assert.match(userBody, /aiJobs\s+AiJob\[\]/, 'User must expose aiJobs AiJob[] back-reference')
})

// ── §5 AiJobAttempt model — fields, relation, unique, no raw payload ─────────

test('§5 AiJobAttempt maps to ai_job_attempts and has all MVP fields', () => {
  const body = block('model', 'AiJobAttempt')
  assert.match(SCHEMA, /@@map\("ai_job_attempts"\)/)
  const required = [
    'id', 'jobId', 'attemptNo', 'status', 'startedAt', 'finishedAt',
    'provider', 'providerRequestId', 'promptTokens', 'completionTokens',
    'totalTokens', 'estimatedCost', 'actualCost', 'errorCode', 'errorMessage',
    'createdAt',
  ]
  for (const f of required) {
    assert.match(body, new RegExp(`(^|\\n)\\s*${f}\\s`), `AiJobAttempt must declare field ${f}`)
  }
})

test('§5 AiJobAttempt.status is enum-backed AiJobAttemptStatus', () => {
  const body = block('model', 'AiJobAttempt')
  assert.match(body, /status\s+AiJobAttemptStatus\s+@default\(RUNNING\)/)
})

test('§5 AiJobAttempt relates to AiJob (cascade) and is unique per (jobId, attemptNo)', () => {
  const body = block('model', 'AiJobAttempt')
  assert.match(body, /job\s+AiJob\s+@relation\(fields:\s*\[jobId\],\s*references:\s*\[id\],\s*onDelete:\s*Cascade\)/)
  assert.match(body, /@@unique\(\[jobId,\s*attemptNo\]\)/)
})

test('§5 AiJobAttempt cost fields use Decimal precision (no float drift)', () => {
  const body = block('model', 'AiJobAttempt')
  assert.match(body, /estimatedCost\s+Decimal\?\s+@db\.Decimal\(10,\s*6\)/)
  assert.match(body, /actualCost\s+Decimal\?\s+@db\.Decimal\(10,\s*6\)/)
})

// ── §6 Privacy: no raw prompt / full provider payload columns ─────────────────

test('§6 AI job tables store NO raw prompt or full provider payload', () => {
  const banned = [
    'rawPrompt', 'promptText', 'prompt ', 'systemPrompt', 'messages',
    'providerPayload', 'rawResponse', 'responseBody', 'fullResponse', 'rawProviderResponse',
  ]
  const jobBody = block('model', 'AiJob')
  const attemptBody = block('model', 'AiJobAttempt')
  for (const b of banned) {
    assert.ok(!jobBody.includes(b), `AiJob must not store ${b.trim()}`)
    assert.ok(!attemptBody.includes(b), `AiJobAttempt must not store ${b.trim()}`)
  }
})

// ── §7 Ledger compatibility: AiUsageLedger UNCHANGED ─────────────────────────

test('§7 AiUsageLedger keeps relatedEntityType/relatedEntityId and gains NO AiJob coupling', () => {
  const ledger = block('model', 'AiUsageLedger')
  assert.match(ledger, /relatedEntityType\s+String\?/, 'ledger keeps relatedEntityType (correlation field)')
  assert.match(ledger, /relatedEntityId\s+String\?/, 'ledger keeps relatedEntityId (correlation field)')
  // The ledger model must NOT have been modified to reference AiJob (no new relation / back-ref)
  assert.ok(!/AiJob/.test(ledger), 'AiUsageLedger must not be coupled to AiJob — correlation is by string id only')
})

// ── §8 Migration is present and purely additive ──────────────────────────────

function migrationSql(): string {
  const migDir = path.join(BACKEND_ROOT, 'prisma', 'migrations')
  const folder = fs.readdirSync(migDir).find((d) => d.endsWith('_add_ai_runtime_jobs'))
  assert.ok(folder, 'an *_add_ai_runtime_jobs migration folder must exist')
  return fs.readFileSync(path.join(migDir, folder!, 'migration.sql'), 'utf8')
}

test('§8 migration creates the two enums and two tables', () => {
  const sql = migrationSql()
  assert.match(sql, /CREATE TYPE "AiJobStatus" AS ENUM/)
  assert.match(sql, /CREATE TYPE "AiJobAttemptStatus" AS ENUM/)
  assert.match(sql, /CREATE TABLE "ai_jobs"/)
  assert.match(sql, /CREATE TABLE "ai_job_attempts"/)
})

test('§8 migration is additive — no destructive ops, no ALTER on existing tables', () => {
  const sql = migrationSql()
  assert.ok(!/DROP TABLE/i.test(sql), 'no DROP TABLE')
  assert.ok(!/DROP COLUMN/i.test(sql), 'no DROP COLUMN')
  assert.ok(!/DROP TYPE/i.test(sql), 'no DROP TYPE')
  assert.ok(!/TRUNCATE/i.test(sql), 'no TRUNCATE')
  assert.ok(!/DELETE FROM/i.test(sql), 'no DELETE FROM')
  // The only ALTER TABLE statements may target the NEW tables (adding their FKs).
  const alters = [...sql.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1])
  for (const tbl of alters) {
    assert.ok(
      tbl === 'ai_jobs' || tbl === 'ai_job_attempts',
      `migration must not ALTER existing table "${tbl}" — only the new ai_jobs/ai_job_attempts`,
    )
  }
})

test('§8 migration FKs point ai_jobs->users and ai_job_attempts->ai_jobs (cascade)', () => {
  const sql = migrationSql()
  assert.match(sql, /ALTER TABLE "ai_jobs" ADD CONSTRAINT[\s\S]*?REFERENCES "users"\("id"\)[\s\S]*?ON DELETE CASCADE/)
  assert.match(sql, /ALTER TABLE "ai_job_attempts" ADD CONSTRAINT[\s\S]*?REFERENCES "ai_jobs"\("id"\)[\s\S]*?ON DELETE CASCADE/)
})

// ── §9 No new dependency introduced by this block ────────────────────────────

test('§9 no queue/Redis dependency added (schema-only block)', () => {
  const pkg = JSON.parse(read('package.json'))
  const all = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) }
  for (const name of Object.keys(all)) {
    assert.ok(
      !/^(redis|ioredis|bull|bullmq|kue|bee-queue|arq|@redis\/.*)$/i.test(name),
      `schema-only block must not add a queue dependency, found: ${name}`,
    )
  }
})
