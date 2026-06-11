'use strict'

const assert = require('node:assert/strict')
const { test } = require('node:test')

// TELEGRAM-INTENT-ROUTING-SINGLE-OWNER-1 — single-owner routing contract.
// Proves: the first deterministic handler to return true owns the message and the
// AI fallback never runs after it; AI runs ONLY when all deterministic handlers
// return false; a thrown handler terminates without running AI (no double response).

const { runTextPipeline } = require('../src/textRouter')

// Build a tracked handler list + AI fallback to assert exactly what ran.
function harness({ winner = null, aiReturns = true, thrower = null } = {}) {
  const calls = []
  const det = ['task', 'lead', 'note', 'showing', 'update_client'].map((name) => ({
    name,
    run: async () => {
      calls.push(name)
      if (thrower === name) throw new Error('boom: secret internal detail')
      return winner === name
    },
  }))
  let aiCalled = false
  const aiFallback = async () => { aiCalled = true; calls.push('ai'); return aiReturns }
  return { det, aiFallback, calls, aiCalledRef: () => aiCalled }
}

// ── A–E: a deterministic handler owns the message → AI NOT called ─────────────
for (const owner of ['task', 'lead', 'note', 'showing', 'update_client']) {
  test(`${owner} owns the message → pipeline stops, AI fallback NOT called`, async () => {
    const h = harness({ winner: owner })
    const res = await runTextPipeline({ deterministic: h.det, aiFallback: h.aiFallback })
    assert.equal(res.handled, true)
    assert.equal(res.owner, owner)
    assert.equal(h.aiCalledRef(), false, 'AI fallback must not run after a deterministic owner')
    // No later deterministic handler ran, and AI never ran.
    assert.ok(!h.calls.includes('ai'))
    const order = ['task', 'lead', 'note', 'showing', 'update_client']
    assert.deepEqual(h.calls, order.slice(0, order.indexOf(owner) + 1), 'handlers run in order, short-circuit at owner')
  })
}

// ── F: nobody owns → AI fallback runs ─────────────────────────────────────────
test('all deterministic handlers decline → AI fallback runs (and owns)', async () => {
  const h = harness({ winner: null, aiReturns: true })
  const res = await runTextPipeline({ deterministic: h.det, aiFallback: h.aiFallback })
  assert.equal(h.aiCalledRef(), true, 'AI fallback runs only when all deterministic declined')
  assert.equal(res.owner, 'ai_fallback')
  assert.deepEqual(h.calls, ['task', 'lead', 'note', 'showing', 'update_client', 'ai'])
})

test('all decline + AI also declines → unhandled (caller shows generic fallback)', async () => {
  const h = harness({ winner: null, aiReturns: false })
  const res = await runTextPipeline({ deterministic: h.det, aiFallback: h.aiFallback })
  assert.equal(res.handled, false)
  assert.equal(res.owner, null)
})

// ── G/H: clarification / ambiguity handlers return true → same as ownership ───
test('a clarification/ambiguity handler that returns true stops AI (G + H)', async () => {
  // The note handler "asks clarification" → returns true; AI must not run.
  const h = harness({ winner: 'note' })
  await runTextPipeline({ deterministic: h.det, aiFallback: h.aiFallback })
  assert.equal(h.aiCalledRef(), false)
})

// ── Defensive: a handler that throws does NOT let AI run (no double response) ──
test('a deterministic handler that throws terminates WITHOUT running AI', async () => {
  const h = harness({ thrower: 'lead' })
  const errors = []
  const res = await runTextPipeline({
    deterministic: h.det,
    aiFallback: h.aiFallback,
    onError: (owner, err) => errors.push({ owner, msg: err.message }),
  })
  assert.equal(res.handled, true)
  assert.equal(res.errored, true)
  assert.equal(res.owner, 'lead')
  assert.equal(h.aiCalledRef(), false, 'AI must not run after a handler that may have already responded')
  assert.equal(errors.length, 1)
  assert.equal(errors[0].owner, 'lead')
  // Later deterministic handlers did not run either.
  assert.deepEqual(h.calls, ['task', 'lead'])
})

test('onError throwing never breaks routing', async () => {
  const h = harness({ thrower: 'task' })
  const res = await runTextPipeline({
    deterministic: h.det,
    aiFallback: h.aiFallback,
    onError: () => { throw new Error('telemetry blew up') },
  })
  assert.equal(res.handled, true)
  assert.equal(h.aiCalledRef(), false)
})

// ── Robustness: no AI fallback configured ─────────────────────────────────────
test('no aiFallback configured → unhandled when all decline', async () => {
  const h = harness({ winner: null })
  const res = await runTextPipeline({ deterministic: h.det })
  assert.equal(res.handled, false)
})

test('malformed handler entries are skipped safely', async () => {
  let aiCalled = false
  const res = await runTextPipeline({
    deterministic: [null, {}, { name: 'x' }, { name: 'good', run: () => true }],
    aiFallback: async () => { aiCalled = true; return true },
  })
  assert.equal(res.owner, 'good')
  assert.equal(aiCalled, false)
})
