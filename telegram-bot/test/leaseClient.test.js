'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')

// TELEGRAM-RUNTIME-LEASE-LOCK-1 — lease client lifecycle vs a fake durable backend
// (models the acquire/renew/release rules) + bot.js wiring source-scan. No secrets.

const { createLeaseClient } = require('../src/leaseClient')

// Fake backend implementing the lease rules (single active holder per leaseKey).
function fakeLeaseBackend() {
  const leases = new Map() // leaseKey → { holderId, expiresAt, status }
  let now = 1000
  const ttl = (s) => now + (s || 90) * 1000
  const route = (path, opts = {}) => {
    const b = opts.body ? JSON.parse(opts.body) : {}
    if (path.endsWith('/runtime-lease/acquire')) {
      const cur = leases.get(b.leaseKey)
      const free = !cur || cur.expiresAt < now || cur.status !== 'active'
      if (!cur || cur.holderId === b.holderId || free) {
        leases.set(b.leaseKey, { holderId: b.holderId, expiresAt: ttl(b.ttlSeconds), status: 'active' })
        return { acquired: true, leaseKey: b.leaseKey, holderId: b.holderId, expiresAt: new Date(ttl(b.ttlSeconds)).toISOString() }
      }
      return { acquired: false, reason: 'lease_held', leaseKey: b.leaseKey, holderId: `${String(cur.holderId).slice(0, 8)}…` }
    }
    if (path.endsWith('/runtime-lease/renew')) {
      const cur = leases.get(b.leaseKey)
      if (cur && cur.holderId === b.holderId && cur.status === 'active' && cur.expiresAt >= now) {
        cur.expiresAt = ttl(b.ttlSeconds)
        return { renewed: true, leaseKey: b.leaseKey, expiresAt: new Date(cur.expiresAt).toISOString() }
      }
      return { renewed: false, reason: !cur ? 'no_lease' : cur.holderId !== b.holderId ? 'lease_lost' : 'expired' }
    }
    if (path.endsWith('/runtime-lease/release')) {
      const cur = leases.get(b.leaseKey)
      if (cur && cur.holderId === b.holderId && cur.status === 'active') { cur.status = 'released'; return { released: true } }
      return { released: false }
    }
    throw new Error(`unexpected ${path}`)
  }
  return { leases, advance: (ms) => { now += ms }, crm: async (p, o) => route(p, o) }
}

test('acquire: free → acquired; held by another → denied (truncated holder)', async () => {
  const be = fakeLeaseBackend()
  const a = createLeaseClient(be.crm)
  const r1 = await a.acquire({ leaseKey: 'telegram-bot:staging:bot', environment: 'staging', holderId: 'A', ttlSeconds: 90 })
  assert.equal(r1.acquired, true)
  const b = createLeaseClient(be.crm)
  const r2 = await b.acquire({ leaseKey: 'telegram-bot:staging:bot', environment: 'staging', holderId: 'B', ttlSeconds: 90 })
  assert.equal(r2.acquired, false)
  assert.equal(r2.reason, 'lease_held')
  assert.ok(!/(^|[^…])B$/.test(String(r2.holderId)), 'denial returns the holder of A (truncated), not B')
})

test('acquire succeeds when the prior lease expired (takeover)', async () => {
  const be = fakeLeaseBackend()
  const a = createLeaseClient(be.crm)
  await a.acquire({ leaseKey: 'k', environment: 'staging', holderId: 'A', ttlSeconds: 90 })
  be.advance(200_000) // past TTL
  const r = await createLeaseClient(be.crm).acquire({ leaseKey: 'k', environment: 'staging', holderId: 'B', ttlSeconds: 90 })
  assert.equal(r.acquired, true)
})

test('renew: same holder extends; wrong holder / lost → renewed:false', async () => {
  const be = fakeLeaseBackend()
  const a = createLeaseClient(be.crm)
  await a.acquire({ leaseKey: 'k', environment: 'staging', holderId: 'A', ttlSeconds: 90 })
  assert.equal((await a.renew('k', 'A', 90)).renewed, true)
  const lost = await a.renew('k', 'WRONG', 90)
  assert.equal(lost.renewed, false)
  assert.equal(lost.reason, 'lease_lost')
})

test('release: current holder releases → another can acquire', async () => {
  const be = fakeLeaseBackend()
  const a = createLeaseClient(be.crm)
  await a.acquire({ leaseKey: 'k', environment: 'staging', holderId: 'A', ttlSeconds: 90 })
  assert.equal((await a.release('k', 'A')).released, true)
  const r = await createLeaseClient(be.crm).acquire({ leaseKey: 'k', environment: 'staging', holderId: 'B', ttlSeconds: 90 })
  assert.equal(r.acquired, true)
})

test('createLeaseClient requires a crm function', () => {
  assert.throws(() => createLeaseClient(null), /requires a crm function/)
})

// ── bot.js wiring (source-scan) ───────────────────────────────────────────────
test('bot.js acquires the lease before polling, renews, gates polling/outbox, releases on shutdown', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'bot.js'), 'utf8')
  // Acquire BEFORE polling; if not acquired, do not start (return).
  const acquireIdx = src.indexOf('acquireRuntimeLease(botUsername)')
  const loopIdx = src.indexOf('while (!pollingStopped')
  assert.ok(acquireIdx > 0 && loopIdx > acquireIdx, 'lease acquired before the poll loop')
  assert.ok(/if \(!ok\) \{[\s\S]*?return\s*\n\s*\}/.test(src), 'acquire failure → do not start polling (return)')
  // Polling loop also stops if the lease is lost.
  assert.ok(/while \(!pollingStopped && !leaseLost\)/.test(src), 'poll loop stops on leaseLost')
  // Outbox worker does not run if lease lost.
  assert.ok(/if \(pollingStopped \|\| leaseLost\) return/.test(src), 'outbox worker gated on leaseLost')
  // Renew interval + lease-lost handling.
  assert.ok(/function startLeaseRenew\(/.test(src) && /leaseClient\.renew\(leaseKey, leaseHolderId/.test(src), 'renew interval present')
  assert.ok(/function onLeaseLost\(/.test(src) && /health\.setLease\(\{ acquired: false, status: 'lost' \}\)/.test(src), 'lost-lease stops + marks health')
  // Shutdown release (best-effort).
  assert.ok(/SIGTERM[\s\S]*?releaseRuntimeLease\(\)/.test(src), 'releases lease on SIGTERM/SIGINT')
  // Health exposes the lease state.
  assert.ok(/health\.setLease\(/.test(src), 'lease state recorded in health')
  // Local/dev disabled by default; staging/prod enabled.
  assert.ok(/function leaseEnabled\(/.test(src) && /inspectRuntime\(process\.env, \{ dockerEnvFile \}\)\.strict/.test(src), 'enabled for staging/prod, off for local/dev')
})
