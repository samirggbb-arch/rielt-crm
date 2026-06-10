import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// AI-INSIGHTS-LAZY-CACHED-1 / BL-198k — additive schema for the AI insight cache.
// Source-scan (no live DB, same as ai-runtime-schema.contract.test.ts): locks the
// structural contract of `ai_insights` + its two enums and verifies the change is
// purely additive (AiUsageLedger and ai_jobs untouched).

const BACKEND_ROOT = path.join(__dirname, '..')
const SCHEMA = fs.readFileSync(path.join(BACKEND_ROOT, 'prisma', 'schema.prisma'), 'utf8')

function block(kind: 'model' | 'enum', name: string): string {
  const m = SCHEMA.match(new RegExp(`${kind}\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`, 'm'))
  assert.ok(m, `${kind} ${name} must exist in schema.prisma`)
  return m![1]
}

const MIGRATION_DIR = path.join(BACKEND_ROOT, 'prisma', 'migrations', '20260610090000_add_ai_insights')

// ── enums ──────────────────────────────────────────────────────────────────────

test('§1 enum AiInsightStatus has the 5 cache states (MISSING is derived, not a DB status)', () => {
  const body = block('enum', 'AiInsightStatus')
  for (const v of ['GENERATING', 'READY', 'STALE', 'FAILED', 'INVALIDATED']) {
    assert.match(body, new RegExp(`\\b${v}\\b`), `AiInsightStatus must include ${v}`)
  }
  assert.ok(!/\bMISSING\b/.test(body), 'MISSING must NOT be a DB status (it is derived from no row)')
})

test('§1 enum AiInsightSource distinguishes AI from system/placeholder', () => {
  const body = block('enum', 'AiInsightSource')
  for (const v of ['AI_GENERATED', 'SYSTEM', 'PLACEHOLDER']) {
    assert.match(body, new RegExp(`\\b${v}\\b`), `AiInsightSource must include ${v}`)
  }
})

// ── model ────────────────────────────────────────────────────────────────────────

test('§2 model AiInsight has the cache fields with safe defaults', () => {
  const body = block('model', 'AiInsight')
  assert.match(body, /scopeType\s+String/, 'scopeType String (taxonomy validated in service)')
  assert.match(body, /scopeId\s+String\s+@default\(""\)/, 'scopeId non-null "" sentinel (keeps the unique enforceable)')
  assert.match(body, /insightType\s+String/, 'insightType String')
  assert.match(body, /source\s+AiInsightSource\s+@default\(AI_GENERATED\)/, 'source defaults AI_GENERATED')
  assert.match(body, /status\s+AiInsightStatus\s+@default\(GENERATING\)/, 'status defaults GENERATING')
  assert.match(body, /sourceHash\s+String\s+@default\(""\)/, 'sourceHash freshness key')
  assert.match(body, /content\s+Json\?/, 'content is nullable Json (sanitized)')
  assert.match(body, /summaryText\s+String\?/, 'summaryText nullable')
  assert.match(body, /generatedAt\s+DateTime\?/, 'generatedAt nullable')
  assert.match(body, /staleAt\s+DateTime\?/, 'staleAt nullable')
  assert.match(body, /invalidatedAt\s+DateTime\?/, 'invalidatedAt nullable')
  assert.match(body, /errorCode\s+String\?/, 'errorCode nullable')
})

test('§2 generatedByJobId is a plain nullable String (no FK → ai_jobs untouched)', () => {
  const body = block('model', 'AiInsight')
  assert.match(body, /generatedByJobId\s+String\?/, 'generatedByJobId is a plain String?')
  assert.ok(!/generatedByJobId.*@relation/.test(body), 'generatedByJobId must NOT be a relation to AiJob')
})

test('§2 model has the per-scope unique + correlation/status indexes + cascade user relation', () => {
  const body = block('model', 'AiInsight')
  assert.match(body, /@@unique\(\[userId,\s*scopeType,\s*scopeId,\s*insightType\]\)/, 'one current insight per user/scope/type')
  assert.match(body, /@@index\(\[generatedByJobId\]\)/, 'job-correlation index')
  assert.match(body, /@@index\(\[status,\s*updatedAt\]\)/, 'status sweep index')
  assert.match(body, /user\s+User\s+@relation\([^)]*onDelete:\s*Cascade/, 'cascade user relation')
  assert.match(body, /@@map\("ai_insights"\)/, 'maps to ai_insights')
})

test('§2 User model gains the aiInsights back-relation', () => {
  const user = block('model', 'User')
  assert.match(user, /aiInsights\s+AiInsight\[\]/, 'User.aiInsights back-relation')
})

test('§3 no raw-prompt / raw-payload columns on AiInsight (privacy)', () => {
  const body = block('model', 'AiInsight')
  for (const banned of ['prompt', 'rawPayload', 'rawPrompt', 'providerPayload']) {
    assert.ok(!new RegExp(`\\b${banned}\\b`, 'i').test(body), `AiInsight must not store ${banned}`)
  }
})

// ── additive migration safety ────────────────────────────────────────────────────

test('§4 migration exists and is purely additive (no DROP/ALTER on existing tables)', () => {
  const sql = fs.readFileSync(path.join(MIGRATION_DIR, 'migration.sql'), 'utf8')
  assert.match(sql, /CREATE TYPE "AiInsightStatus"/, 'creates the status enum')
  assert.match(sql, /CREATE TYPE "AiInsightSource"/, 'creates the source enum')
  assert.match(sql, /CREATE TABLE "ai_insights"/, 'creates the table')
  assert.match(sql, /CREATE UNIQUE INDEX "ai_insights_userId_scopeType_scopeId_insightType_key"/, 'per-scope unique')
  assert.match(sql, /REFERENCES "users"\("id"\) ON DELETE CASCADE/, 'cascade FK to users')
  assert.ok(!/\bDROP\b|\bTRUNCATE\b/i.test(sql), 'no DROP/TRUNCATE')
  // must not ALTER any pre-existing AI/CRM table
  assert.ok(!/ALTER TABLE "(users|ai_jobs|ai_job_attempts|ai_usage_ledger|ai_credit_accounts|clients|deals|properties)"/.test(sql), 'no ALTER on existing tables')
})

test('§4 AiUsageLedger and ai_jobs are unchanged by this block', () => {
  // The ledger model still carries the existing correlation columns and is not
  // re-shaped here; ai_jobs keeps its chargedLedgerId latch column.
  const ledger = block('model', 'AiUsageLedger')
  assert.match(ledger, /relatedEntityType\s+String\?/, 'AiUsageLedger.relatedEntityType unchanged')
  assert.match(ledger, /relatedEntityId\s+String\?/, 'AiUsageLedger.relatedEntityId unchanged')
  const sql = fs.readFileSync(path.join(MIGRATION_DIR, 'migration.sql'), 'utf8')
  assert.ok(!/ai_usage_ledger/.test(sql), 'migration does not touch ai_usage_ledger')
  assert.ok(!/"ai_jobs"/.test(sql), 'migration does not touch ai_jobs')
})
