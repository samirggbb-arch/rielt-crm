import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import path from 'node:path'

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — source-scan contracts: DB-backed single-active-runtime
// lease (additive model/migration), race-safe acquire/renew/release, bot-secret endpoints,
// no secrets, no provider/ledger.

const REPO = path.join(__dirname, '..', '..')
const readBack = (rel: string) => fs.readFileSync(path.join(REPO, 'backend', rel), 'utf8')

test('TelegramRuntimeLease model exists, additive, with leaseKey unique + due indexes', () => {
  const schema = readBack('prisma/schema.prisma')
  const block = schema.match(/model TelegramRuntimeLease \{[\s\S]*?\n\}/)?.[0] ?? ''
  assert.ok(block.length > 0, 'model present')
  assert.ok(/@@map\("telegram_runtime_leases"\)/.test(block), 'maps to telegram_runtime_leases')
  assert.ok(/leaseKey\s+String\s+@unique/.test(block), 'leaseKey unique')
  for (const f of ['holderId', 'expiresAt', 'renewedAt', 'status', 'environment']) {
    assert.ok(new RegExp(`\\b${f}\\b`).test(block), `has ${f}`)
  }
  assert.ok(!/@relation/.test(block), 'no relation to existing models (additive)')
})

test('lease migration is additive (CREATE TABLE only)', () => {
  const sql = fs.readFileSync(path.join(REPO, 'backend', 'prisma', 'migrations', '20260612120000_add_telegram_runtime_lease', 'migration.sql'), 'utf8')
  assert.ok(/CREATE TABLE "telegram_runtime_leases"/.test(sql), 'creates the table')
  assert.ok(/CREATE UNIQUE INDEX "telegram_runtime_leases_leaseKey_key"/.test(sql), 'unique leaseKey index')
  assert.ok(!/DROP |TRUNCATE|DELETE FROM|ALTER TABLE "(?!telegram_runtime_leases)/.test(sql), 'no destructive ops on existing tables')
})

test('acquire is race-safe (unique create + conditional steal) and holder-aware', () => {
  const svc = readBack('src/services/telegram-runtime-lease.service.ts')
  // First-acquire relies on the unique leaseKey to settle a create race.
  assert.ok(/prisma\.telegramRuntimeLease\.create\(/.test(svc) && /err\.code === 'P2002'/.test(svc), 'create-race settled via unique constraint (P2002)')
  // Same holder → reacquire; different holder → steal ONLY if expired/released (conditional updateMany).
  assert.ok(/existing\.holderId === input\.holderId/.test(svc), 'same holder reacquires')
  assert.ok(/holderId: \{ not: input\.holderId \}[\s\S]*?expiresAt: \{ lt: now \}[\s\S]*?status: \{ in: \['released', 'expired'\] \}/.test(svc), 'steal only if expired/released, by another holder')
  assert.ok(/steal\.count === 1/.test(svc), 'steal decided by the conditional update count (no double-hold)')
  // Denied when held + unexpired by another → lease_held with truncated holder.
  assert.ok(/reason: 'lease_held'/.test(svc) && /safeHolder\(/.test(svc), 'denial returns lease_held + truncated holder')
})

test('renew requires same holder + not expired; release is holder-scoped', () => {
  const svc = readBack('src/services/telegram-runtime-lease.service.ts')
  assert.ok(/updateMany\(\{\s*where: \{ leaseKey, holderId, status: 'active', expiresAt: \{ gte: now \} \}/.test(svc.replace(/\n\s*/g, ' ')), 'renew only if active + same holder + not expired')
  assert.ok(/reason = !cur \? 'no_lease' : cur\.holderId !== holderId \? 'lease_lost' : 'expired'/.test(svc), 'renew failure reason classified (lease_lost / expired)')
  assert.ok(/where: \{ leaseKey, holderId, status: 'active' \},\s*data: \{ status: 'released'/.test(svc.replace(/\n\s*/g, ' ')), 'release only by current holder')
})

test('ttl is clamped + no token/secret/provider/ledger in the lease service', () => {
  const svc = readBack('src/services/telegram-runtime-lease.service.ts')
  assert.ok(/TTL_MIN\s*=\s*30/.test(svc) && /TTL_MAX\s*=\s*300/.test(svc) && /function clampTtl/.test(svc), 'ttl clamped 30..300')
  for (const banned of ['anthropic', 'claude', 'spendAiCredits', 'aiUsageLedger', 'TELEGRAM_BOT_TOKEN', 'x-telegram-bot-secret']) {
    assert.ok(!new RegExp(banned, 'i').test(svc), `service must not reference ${banned}`)
  }
})

test('lease endpoints are bot-secret guarded with required fields', () => {
  const routes = readBack('src/routes/telegram.routes.ts')
  for (const r of ['acquire', 'renew', 'release']) {
    assert.ok(new RegExp(`router\\.post\\('/bot/runtime-lease/${r}'`).test(routes), `POST /bot/runtime-lease/${r} registered`)
  }
  const ctrl = readBack('src/controllers/telegram.controller.ts')
  for (const fn of ['botLeaseAcquire', 'botLeaseRenew', 'botLeaseRelease']) {
    const block = ctrl.match(new RegExp(`export async function ${fn}[\\s\\S]*?\\n}`))?.[0] ?? ''
    assert.ok(block.length > 0 && /hasBotAccess\(req\)/.test(block), `${fn} guarded by hasBotAccess`)
    assert.ok(/required/.test(block), `${fn} validates required fields`)
  }
})
