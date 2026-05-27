import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveModel } from '../src/services/aiModelRouter.service'

// ── lead_parsing — no env vars ────────────────────────────────────────────────

test('resolveModel lead_parsing — no env vars — returns safe default model', (t) => {
  const savedBase = process.env.CLAUDE_PARSING_MODEL
  const savedBiz = process.env.CLAUDE_BUSINESS_PARSING_MODEL
  delete process.env.CLAUDE_PARSING_MODEL
  delete process.env.CLAUDE_BUSINESS_PARSING_MODEL
  t.after(() => {
    if (savedBase !== undefined) process.env.CLAUDE_PARSING_MODEL = savedBase
    if (savedBiz !== undefined) process.env.CLAUDE_BUSINESS_PARSING_MODEL = savedBiz
  })

  const r = resolveModel({ actionType: 'lead_parsing' })
  assert.equal(r.provider, 'anthropic')
  assert.equal(r.model, 'claude-sonnet-4-6')
  assert.equal(r.configSource, 'fallback')
  assert.equal(r.actionType, 'lead_parsing')
  assert.equal(r.creditCost, 1)
  assert.ok(r.reason.length > 0, 'reason must be non-empty')
})

// ── lead_parsing — CLAUDE_PARSING_MODEL set ───────────────────────────────────

test('resolveModel lead_parsing — CLAUDE_PARSING_MODEL set — uses env model', (t) => {
  const saved = process.env.CLAUDE_PARSING_MODEL
  process.env.CLAUDE_PARSING_MODEL = 'claude-haiku-4-5-20251001'
  t.after(() => {
    if (saved !== undefined) process.env.CLAUDE_PARSING_MODEL = saved
    else delete process.env.CLAUDE_PARSING_MODEL
  })

  const r = resolveModel({ actionType: 'lead_parsing' })
  assert.equal(r.model, 'claude-haiku-4-5-20251001')
  assert.equal(r.configSource, 'static_default')
  assert.equal(r.provider, 'anthropic')
})

// ── lead_parsing — business plan routing ─────────────────────────────────────

test('resolveModel lead_parsing business — CLAUDE_BUSINESS_PARSING_MODEL set — uses business model', (t) => {
  const savedBiz = process.env.CLAUDE_BUSINESS_PARSING_MODEL
  const savedBase = process.env.CLAUDE_PARSING_MODEL
  process.env.CLAUDE_BUSINESS_PARSING_MODEL = 'claude-opus-4-7'
  process.env.CLAUDE_PARSING_MODEL = 'claude-sonnet-4-6'
  t.after(() => {
    if (savedBiz !== undefined) process.env.CLAUDE_BUSINESS_PARSING_MODEL = savedBiz
    else delete process.env.CLAUDE_BUSINESS_PARSING_MODEL
    if (savedBase !== undefined) process.env.CLAUDE_PARSING_MODEL = savedBase
    else delete process.env.CLAUDE_PARSING_MODEL
  })

  const r = resolveModel({ actionType: 'lead_parsing', plan: 'business' })
  assert.equal(r.model, 'claude-opus-4-7')
  assert.equal(r.configSource, 'env')
})

test('resolveModel lead_parsing business — no CLAUDE_BUSINESS_PARSING_MODEL — inherits base env model', (t) => {
  const savedBiz = process.env.CLAUDE_BUSINESS_PARSING_MODEL
  const savedBase = process.env.CLAUDE_PARSING_MODEL
  delete process.env.CLAUDE_BUSINESS_PARSING_MODEL
  process.env.CLAUDE_PARSING_MODEL = 'claude-sonnet-4-6'
  t.after(() => {
    if (savedBiz !== undefined) process.env.CLAUDE_BUSINESS_PARSING_MODEL = savedBiz
    if (savedBase !== undefined) process.env.CLAUDE_PARSING_MODEL = savedBase
    else delete process.env.CLAUDE_PARSING_MODEL
  })

  const r = resolveModel({ actionType: 'lead_parsing', plan: 'business' })
  assert.equal(r.model, 'claude-sonnet-4-6')
  assert.equal(r.configSource, 'static_default')
})

test('resolveModel lead_parsing business — no env vars — safe default', (t) => {
  const savedBase = process.env.CLAUDE_PARSING_MODEL
  const savedBiz = process.env.CLAUDE_BUSINESS_PARSING_MODEL
  delete process.env.CLAUDE_PARSING_MODEL
  delete process.env.CLAUDE_BUSINESS_PARSING_MODEL
  t.after(() => {
    if (savedBase !== undefined) process.env.CLAUDE_PARSING_MODEL = savedBase
    if (savedBiz !== undefined) process.env.CLAUDE_BUSINESS_PARSING_MODEL = savedBiz
  })

  const r = resolveModel({ actionType: 'lead_parsing', plan: 'business' })
  assert.equal(r.model, 'claude-sonnet-4-6')
  assert.equal(r.configSource, 'fallback')
})

// ── Non-business plans use same model as no-plan call ────────────────────────

test('resolveModel lead_parsing pro — same model as no-plan call', (t) => {
  const saved = process.env.CLAUDE_PARSING_MODEL
  process.env.CLAUDE_PARSING_MODEL = 'claude-sonnet-4-6'
  t.after(() => {
    if (saved !== undefined) process.env.CLAUDE_PARSING_MODEL = saved
    else delete process.env.CLAUDE_PARSING_MODEL
  })

  const withPlan = resolveModel({ actionType: 'lead_parsing', plan: 'pro' })
  const withoutPlan = resolveModel({ actionType: 'lead_parsing' })
  assert.equal(withPlan.model, withoutPlan.model)
  assert.equal(withPlan.configSource, withoutPlan.configSource)
})

// ── Unknown actionType ────────────────────────────────────────────────────────

test('resolveModel — unknown actionType — safe default, reason mentions unknown', (t) => {
  const savedBase = process.env.CLAUDE_PARSING_MODEL
  delete process.env.CLAUDE_PARSING_MODEL
  t.after(() => {
    if (savedBase !== undefined) process.env.CLAUDE_PARSING_MODEL = savedBase
  })

  const r = resolveModel({ actionType: 'completely_unknown_future_action' })
  assert.equal(r.provider, 'anthropic')
  assert.equal(r.model, 'claude-sonnet-4-6')
  assert.equal(r.actionType, 'completely_unknown_future_action')
  assert.ok(r.reason.includes('unknown actionType'), `expected reason to include "unknown actionType", got: "${r.reason}"`)
})

test('resolveModel — unknown actionType with base env — uses base env model', (t) => {
  const saved = process.env.CLAUDE_PARSING_MODEL
  process.env.CLAUDE_PARSING_MODEL = 'claude-haiku-4-5-20251001'
  t.after(() => {
    if (saved !== undefined) process.env.CLAUDE_PARSING_MODEL = saved
    else delete process.env.CLAUDE_PARSING_MODEL
  })

  const r = resolveModel({ actionType: 'future_action_type' })
  assert.equal(r.model, 'claude-haiku-4-5-20251001')
  assert.equal(r.configSource, 'static_default')
})

// ── creditCost ────────────────────────────────────────────────────────────────

test('resolveModel — creditCost for lead_parsing is 1', () => {
  const r = resolveModel({ actionType: 'lead_parsing' })
  assert.equal(r.creditCost, 1)
})

test('resolveModel — creditCost for unknown actionType defaults to 1', () => {
  const r = resolveModel({ actionType: 'not_a_real_action_xyz' })
  assert.equal(r.creditCost, 1)
})

// ── Shape invariants ──────────────────────────────────────────────────────────

test('resolveModel — maxTokens is a positive integer', () => {
  const r = resolveModel({ actionType: 'lead_parsing' })
  assert.ok(Number.isInteger(r.maxTokens) && r.maxTokens > 0, `maxTokens must be positive integer, got ${r.maxTokens}`)
})

test('resolveModel — resolution always includes all required fields', () => {
  const r = resolveModel({ actionType: 'lead_parsing', plan: 'trial', userId: 'u1', source: 'telegram' })
  assert.ok('provider' in r)
  assert.ok('model' in r)
  assert.ok('actionType' in r)
  assert.ok('configSource' in r)
  assert.ok('maxTokens' in r)
  assert.ok('creditCost' in r)
  assert.ok('reason' in r)
})
