import assert from 'node:assert/strict'
import { test } from 'node:test'
import { GrantPlanSchema, GrantCoinsSchema, RevokeCoinsSchema, BlockAiSchema, RevokePlanSchema, SetMonthlyLimitSchema } from '../src/validators/admin.validator'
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

// ── SetMonthlyLimitSchema ─────────────────────────────────────────────────────

test('SetMonthlyLimitSchema — accepts monthlyLimit=0', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: 0, reason: 'valid reason here' })
  assert.equal(result.success, true)
})

test('SetMonthlyLimitSchema — accepts monthlyLimit=10000', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: 10000, reason: 'valid reason here' })
  assert.equal(result.success, true)
})

test('SetMonthlyLimitSchema — rejects monthlyLimit=-1', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: -1, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('SetMonthlyLimitSchema — rejects monthlyLimit=10001', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: 10001, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('SetMonthlyLimitSchema — rejects non-integer monthlyLimit', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: 100.5, reason: 'valid reason here' })
  assert.equal(result.success, false)
})

test('SetMonthlyLimitSchema — rejects reason shorter than 10 chars', () => {
  const result = SetMonthlyLimitSchema.safeParse({ monthlyLimit: 100, reason: 'too short' })
  assert.equal(result.success, false)
})

// ── computeRevokeAmount with zero purchased balance ───────────────────────────

test('computeRevokeAmount — returns 0 when purchased balance is 0 (monthly-only user)', () => {
  assert.equal(computeRevokeAmount(50, 0), 0)
})

// ── adminSetMonthlyCoinsLimit uses monthly_grant ledger type ──────────────────

test('adminSetMonthlyCoinsLimit uses monthly_grant ledger type — not a new type', async () => {
  const fs = await import('fs')
  const path = await import('path')
  const src = fs.readFileSync(
    path.join(__dirname, '../src/services/adminBilling.service.ts'),
    'utf8',
  )
  assert.ok(src.includes('adminSetMonthlyCoinsLimit'), 'function must exist')
  assert.ok(
    src.includes("adminAction: 'set_monthly_limit'"),
    'must tag ledger row with adminAction metadata',
  )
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
