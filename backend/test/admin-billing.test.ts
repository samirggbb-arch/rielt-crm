import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GrantPlanSchema, GrantCoinsSchema, RevokeCoinsSchema, BlockAiSchema, RevokePlanSchema } from '../src/validators/admin.validator'
import { computeRevokeAmount } from '../src/services/adminBilling.service'

// ── Validator: reason ─────────────────────────────────────────────────────────

test('GrantPlanSchema — rejects reason shorter than 10 chars', () => {
  const result = GrantPlanSchema.safeParse({ plan: 'pro', reason: 'short' })
  assert.equal(result.success, false)
  assert.match(result.error!.issues[0]!.message, /10/)
})

test('GrantPlanSchema — rejects missing reason', () => {
  const result = GrantPlanSchema.safeParse({ plan: 'pro' })
  assert.equal(result.success, false)
})

test('RevokePlanSchema — rejects reason shorter than 10 chars', () => {
  const result = RevokePlanSchema.safeParse({ reason: 'tiny' })
  assert.equal(result.success, false)
})

test('BlockAiSchema — accepts reason of exactly 10 chars', () => {
  const result = BlockAiSchema.safeParse({ reason: '1234567890' })
  assert.equal(result.success, true)
})

test('BlockAiSchema — rejects reason of 9 chars', () => {
  const result = BlockAiSchema.safeParse({ reason: '123456789' })
  assert.equal(result.success, false)
})

// ── Validator: plan enum ──────────────────────────────────────────────────────

test('GrantPlanSchema — rejects invalid plan value', () => {
  const result = GrantPlanSchema.safeParse({ plan: 'enterprise', reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('GrantPlanSchema — accepts all valid plan values', () => {
  for (const plan of ['free', 'trial', 'pro', 'business'] as const) {
    const result = GrantPlanSchema.safeParse({ plan, reason: 'valid reason here' })
    assert.equal(result.success, true, `plan="${plan}" should be accepted`)
  }
})

// ── Validator: amount ─────────────────────────────────────────────────────────

test('GrantCoinsSchema — rejects amount=0', () => {
  const result = GrantCoinsSchema.safeParse({ amount: 0, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('GrantCoinsSchema — rejects amount=5001', () => {
  const result = GrantCoinsSchema.safeParse({ amount: 5001, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('GrantCoinsSchema — rejects negative amount', () => {
  const result = GrantCoinsSchema.safeParse({ amount: -1, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('GrantCoinsSchema — rejects non-integer amount', () => {
  const result = GrantCoinsSchema.safeParse({ amount: 1.5, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('GrantCoinsSchema — accepts amount=1', () => {
  const result = GrantCoinsSchema.safeParse({ amount: 1, reason: 'valid reason here' })
  assert.equal(result.success, true)
})

test('GrantCoinsSchema — accepts amount=5000', () => {
  const result = GrantCoinsSchema.safeParse({ amount: 5000, reason: 'valid reason here' })
  assert.equal(result.success, true)
})

test('RevokeCoinsSchema — same shape as GrantCoinsSchema', () => {
  const good = { amount: 100, reason: 'admin revoke coins' }
  assert.equal(RevokeCoinsSchema.safeParse(good).success, true)
  assert.equal(RevokeCoinsSchema.safeParse({ ...good, amount: 0 }).success, false)
})

// ── computeRevokeAmount — purchased balance never goes negative ────────────────

test('computeRevokeAmount — clamps to available balance', () => {
  assert.equal(computeRevokeAmount(100, 50), 50)
})

test('computeRevokeAmount — full amount when balance is sufficient', () => {
  assert.equal(computeRevokeAmount(50, 100), 50)
})

test('computeRevokeAmount — allows exact balance revoke', () => {
  assert.equal(computeRevokeAmount(100, 100), 100)
})

test('computeRevokeAmount — returns 0 when balance is 0', () => {
  assert.equal(computeRevokeAmount(100, 0), 0)
})

test('computeRevokeAmount — returns 0 for negative balance (defensive)', () => {
  assert.equal(computeRevokeAmount(50, -10), 0)
})

// ── Ledger type invariant — "adjustment" is never used ────────────────────────

test('adminBilling service uses only "refund" type for coin revoke — not "adjustment"', async () => {
  // Read the service source and assert "adjustment" is not used as a ledger type value
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminBilling.service.ts'),
    'utf8',
  )
  assert.ok(!src.includes("type: 'adjustment'"), 'should not use type=adjustment')
  assert.ok(src.includes("type: 'refund'"), 'should use type=refund for coin revoke')
})
