'use strict'

// TELEGRAM-BOT-LEASE-SELF-RECOVERY-1 — deterministic tests for the lease recovery controller
// and the health recovery fields. Uses a manual fake scheduler/clock + injected acquire so
// there are no real timers or network.

const assert = require('node:assert/strict')
const { test } = require('node:test')
const { createLeaseRecovery } = require('../src/leaseRecovery')
const { createRuntimeHealth } = require('../src/runtimeHealth')

// Manual virtual-time scheduler. advance(ms) runs due callbacks in time order, including
// callbacks scheduled during execution (so backoff chains resolve in one advance call).
function makeScheduler() {
  let seq = 0
  let current = 0
  const tasks = new Map()
  return {
    now: () => current,
    setTimeout: (fn, delay) => {
      const id = ++seq
      tasks.set(id, { fn, at: current + (delay || 0) })
      return { id, unref() {} }
    },
    clearTimeout: (h) => { if (h && tasks.has(h.id)) tasks.delete(h.id) },
    async advance(ms) {
      const target = current + ms
      for (;;) {
        let pick = null
        for (const [id, t] of tasks) {
          if (t.at <= target && (pick === null || t.at < pick.t.at || (t.at === pick.t.at && id < pick.id))) pick = { id, t }
        }
        if (!pick) break
        tasks.delete(pick.id)
        current = pick.t.at
        await pick.t.fn()
      }
      current = target
    },
    pending: () => tasks.size,
  }
}

// No jitter → deterministic delays exactly equal to the base backoff.
const NO_JITTER = () => 0.5

function makeController(over = {}) {
  const sched = makeScheduler()
  const calls = { acquire: 0, recovered: 0, schedules: [] }
  const acquireFn = over.acquire || (async () => false)
  const recoveredFn = over.onRecovered || (async () => {})
  const ctl = createLeaseRecovery({
    acquire: async () => { calls.acquire += 1; return acquireFn() },
    onRecovered: async () => { calls.recovered += 1; return recoveredFn() },
    canRecover: over.canRecover,
    onSchedule: (info) => calls.schedules.push(info),
    setTimeout: sched.setTimeout,
    clearTimeout: sched.clearTimeout,
    now: sched.now,
    random: NO_JITTER,
  })
  return { ctl, sched, calls }
}

test('transient renew failure → recovery retries with 5s/10s/20s backoff, then re-acquires', async () => {
  let n = 0
  const { ctl, sched, calls } = makeController({
    acquire: async () => { n += 1; return n >= 3 }, // fail, fail, succeed
  })
  assert.equal(ctl.start('renew_failed'), true)
  assert.equal(ctl.isActive(), true)
  // first attempt scheduled at +5s
  assert.equal(ctl.state().nextAttemptAt, 5000)
  assert.equal(ctl.state().attempts, 1)

  await sched.advance(5000)   // attempt 1 → fail → schedule +10s
  assert.equal(calls.acquire, 1)
  assert.equal(ctl.state().nextAttemptAt, 15000)

  await sched.advance(10000)  // attempt 2 → fail → schedule +20s
  assert.equal(calls.acquire, 2)
  assert.equal(ctl.state().nextAttemptAt, 35000)

  await sched.advance(20000)  // attempt 3 → succeed → recovered
  assert.equal(calls.acquire, 3)
  assert.equal(calls.recovered, 1)
  assert.equal(ctl.isActive(), false)
  assert.equal(sched.pending(), 0, 'no lingering timer after recovery')
})

test('successful first re-acquire resumes polling immediately', async () => {
  const { ctl, sched, calls } = makeController({ acquire: async () => true })
  ctl.start('renew_failed')
  await sched.advance(5000)
  assert.equal(calls.acquire, 1)
  assert.equal(calls.recovered, 1)
  assert.equal(ctl.isActive(), false)
})

test('renew failure counter / recovery state reset is signalled via onRecovered exactly once', async () => {
  let n = 0
  const { ctl, sched, calls } = makeController({ acquire: async () => { n += 1; return n >= 2 } })
  ctl.start('renew_failed')
  await sched.advance(5000)   // fail
  await sched.advance(10000)  // succeed
  assert.equal(calls.recovered, 1, 'onRecovered (which resets counters) called once')
  // further time passes — no extra attempts or recoveries
  await sched.advance(60000)
  assert.equal(calls.recovered, 1)
  assert.equal(calls.acquire, 2)
})

test('duplicate polling / shutdown (canRecover=false) does NOT auto-recover', async () => {
  const { ctl, sched, calls } = makeController({ canRecover: () => false, acquire: async () => true })
  assert.equal(ctl.start('renew_failed'), false, 'start refused while unsafe')
  assert.equal(ctl.isActive(), false)
  await sched.advance(120000)
  assert.equal(calls.acquire, 0, 'never attempted re-acquire')
  assert.equal(calls.recovered, 0, 'never resumed polling')
  assert.equal(sched.pending(), 0)
})

test('canRecover turning false mid-loop stops recovery before any unsafe re-acquire', async () => {
  let safe = true
  const { ctl, sched, calls } = makeController({
    canRecover: () => safe,
    acquire: async () => false,
  })
  ctl.start('renew_failed')
  await sched.advance(5000) // attempt 1 → fail → reschedule
  assert.equal(calls.acquire, 1)
  safe = false              // e.g. a 409 duplicate detected in the meantime
  await sched.advance(10000) // guard fires before acquire
  assert.equal(calls.acquire, 1, 'no further re-acquire once unsafe')
  assert.equal(ctl.isActive(), false)
})

test('stop() cancels a pending recovery attempt', async () => {
  const { ctl, sched, calls } = makeController({ acquire: async () => true })
  ctl.start('renew_failed')
  assert.equal(sched.pending(), 1)
  ctl.stop()
  assert.equal(ctl.isActive(), false)
  assert.equal(sched.pending(), 0)
  await sched.advance(60000)
  assert.equal(calls.acquire, 0)
  assert.equal(calls.recovered, 0)
})

test('acquire throwing is treated as a failed attempt and reschedules', async () => {
  let n = 0
  const { ctl, sched, calls } = makeController({
    acquire: async () => { n += 1; if (n === 1) throw new Error('backend unreachable'); return true },
  })
  ctl.start('renew_failed')
  await sched.advance(5000)   // attempt 1 throws → reschedule
  assert.equal(ctl.isActive(), true)
  await sched.advance(10000)  // attempt 2 succeeds
  assert.equal(calls.recovered, 1)
  assert.equal(ctl.isActive(), false)
})

test('backoff caps at 60s after the base 5/10/20 schedule', async () => {
  const { ctl, sched } = makeController({ acquire: async () => false })
  ctl.start('renew_failed')
  await sched.advance(5000)   // → next +10s
  await sched.advance(10000)  // → next +20s
  await sched.advance(20000)  // → next +40s
  assert.equal(ctl.state().nextAttemptAt - sched.now(), 40000)
  await sched.advance(40000)  // → next +60s (cap)
  assert.equal(ctl.state().nextAttemptAt - sched.now(), 60000)
  await sched.advance(60000)  // → still +60s (cap holds)
  assert.equal(ctl.state().nextAttemptAt - sched.now(), 60000)
})

test('idempotent start: a second start() while active is a no-op', async () => {
  const { ctl, sched, calls } = makeController({ acquire: async () => false })
  ctl.start('renew_failed')
  assert.equal(ctl.start('renew_failed'), false)
  assert.equal(sched.pending(), 1, 'only one timer scheduled')
  assert.equal(calls.schedules.length, 1)
})

test('health snapshot reports recovery state + renew failures (no secrets)', () => {
  const health = createRuntimeHealth({ now: () => 1_000_000 })
  let snap = health.snapshot()
  assert.equal(snap.leaseRenewFailures, 0)
  assert.deepEqual(snap.leaseRecovery, { active: false, reason: null, attempts: 0, nextAttemptAt: null })

  health.setLeaseRenewFailures(2)
  health.setPollingStoppedReason('lease_lost_renew_failed')
  health.setLeaseRecovery({ active: true, reason: 'renew_failed', attempts: 2, nextAttemptAt: 1_000_000 + 20000 })
  snap = health.snapshot()
  assert.equal(snap.leaseRenewFailures, 2)
  assert.equal(snap.pollingStoppedReason, 'lease_lost_renew_failed')
  assert.equal(snap.leaseRecovery.active, true)
  assert.equal(snap.leaseRecovery.reason, 'renew_failed')
  assert.equal(snap.leaseRecovery.attempts, 2)
  assert.equal(snap.leaseRecovery.nextAttemptAt, new Date(1_020_000).toISOString())

  // resume clears recovery + recoverable stop reason
  health.clearLeaseRecovery()
  health.clearPollingStoppedReason()
  health.setLeaseRenewFailures(0)
  snap = health.snapshot()
  assert.equal(snap.pollingStoppedReason, null)
  assert.deepEqual(snap.leaseRecovery, { active: false, reason: null, attempts: 0, nextAttemptAt: null })

  // no token-like secret anywhere in the snapshot
  assert.ok(!/bot\d+:[A-Za-z0-9_-]{20,}/.test(JSON.stringify(snap)))
})
