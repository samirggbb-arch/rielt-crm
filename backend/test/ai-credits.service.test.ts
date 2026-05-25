import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ACTION_CREDIT_COSTS,
  getActionCreditCost,
  calculateSpendBreakdown,
  checkBalanceSufficiency,
  type AccountSnapshot,
} from '../src/services/ai-credits.service'

// ── 1. Action cost table ──────────────────────────────────────────────────────

test('getActionCreditCost returns correct cost for known action types', () => {
  assert.equal(getActionCreditCost('lead_parsing'), 1)
  assert.equal(getActionCreditCost('text_lead_parse'), 1)
  assert.equal(getActionCreditCost('screenshot_lead_parse'), 3)
  assert.equal(getActionCreditCost('voice_lead_parse'), 2)
  assert.equal(getActionCreditCost('document_lead_parse'), 5)
  assert.equal(getActionCreditCost('message_draft'), 2)
  assert.equal(getActionCreditCost('daily_summary'), 3)
  assert.equal(getActionCreditCost('pipeline_analysis'), 5)
  assert.equal(getActionCreditCost('weekly_report'), 5)
})

test('getActionCreditCost returns default cost of 1 for unknown action types', () => {
  assert.equal(getActionCreditCost('unknown_action'), 1)
  assert.equal(getActionCreditCost(''), 1)
  assert.equal(getActionCreditCost('future_feature_xyz'), 1)
})

test('ACTION_CREDIT_COSTS table contains no zero-cost entries', () => {
  for (const [action, cost] of Object.entries(ACTION_CREDIT_COSTS)) {
    assert.ok(cost > 0, `action "${action}" has non-positive cost ${cost}`)
  }
})

// ── 2. Spend breakdown: monthly first, purchased second ───────────────────────

test('calculateSpendBreakdown uses monthly credits first', () => {
  const result = calculateSpendBreakdown(100, 50, 30)
  assert.ok(result !== null)
  assert.equal(result.fromMonthly, 30)
  assert.equal(result.fromPurchased, 0)
  assert.equal(result.total, 30)
})

test('calculateSpendBreakdown spills into purchased when monthly is not enough', () => {
  const result = calculateSpendBreakdown(10, 50, 30)
  assert.ok(result !== null)
  assert.equal(result.fromMonthly, 10)
  assert.equal(result.fromPurchased, 20)
  assert.equal(result.total, 30)
})

test('calculateSpendBreakdown uses only purchased when monthly is zero', () => {
  const result = calculateSpendBreakdown(0, 50, 5)
  assert.ok(result !== null)
  assert.equal(result.fromMonthly, 0)
  assert.equal(result.fromPurchased, 5)
  assert.equal(result.total, 5)
})

test('calculateSpendBreakdown returns null when total is insufficient', () => {
  const result = calculateSpendBreakdown(5, 3, 10)
  assert.equal(result, null)
})

test('calculateSpendBreakdown returns null when both buckets are zero', () => {
  assert.equal(calculateSpendBreakdown(0, 0, 1), null)
})

test('calculateSpendBreakdown allows exact spend of total balance', () => {
  const result = calculateSpendBreakdown(50, 50, 100)
  assert.ok(result !== null)
  assert.equal(result.fromMonthly, 50)
  assert.equal(result.fromPurchased, 50)
  assert.equal(result.total, 100)
})

// ── 3. Balance sufficiency check ──────────────────────────────────────────────

test('checkBalanceSufficiency returns no_account for null input', () => {
  const result = checkBalanceSufficiency(null, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'no_account')
  assert.equal(result.balance, 0)
})

test('checkBalanceSufficiency returns ai_blocked when isAiBlocked is true', () => {
  const account: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 0,
    purchasedCreditsBalance: 100,
    isAiBlocked: true,
  }
  const result = checkBalanceSufficiency(account, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'ai_blocked')
  assert.equal(result.balance, 0)
})

test('checkBalanceSufficiency returns insufficient_credits when balance is too low', () => {
  const account: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 248,
    purchasedCreditsBalance: 0,
    isAiBlocked: false,
  }
  // remaining monthly = 2, purchased = 0, total = 2; cost = 5
  const result = checkBalanceSufficiency(account, 5)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'insufficient_credits')
  assert.equal(result.balance, 2)
})

test('checkBalanceSufficiency returns allowed when monthly credits cover cost', () => {
  const account: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 100,
    purchasedCreditsBalance: 0,
    isAiBlocked: false,
  }
  // remaining = 150, cost = 5
  const result = checkBalanceSufficiency(account, 5)
  assert.equal(result.allowed, true)
  assert.equal(result.balance, 150)
  assert.equal(result.reason, undefined)
})

test('checkBalanceSufficiency returns allowed when purchased credits cover deficit', () => {
  const account: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 248,
    purchasedCreditsBalance: 50,
    isAiBlocked: false,
  }
  // remaining monthly = 2, purchased = 50, total = 52; cost = 5
  const result = checkBalanceSufficiency(account, 5)
  assert.equal(result.allowed, true)
  assert.equal(result.balance, 52)
})

test('checkBalanceSufficiency treats over-used monthly as zero remaining', () => {
  // monthlyCreditsUsed can exceed limit if concurrent requests slipped through
  const account: AccountSnapshot = {
    monthlyCreditsLimit: 10,
    monthlyCreditsUsed: 15,
    purchasedCreditsBalance: 20,
    isAiBlocked: false,
  }
  // Math.max(0, 10 - 15) = 0; total = 0 + 20 = 20; cost = 5 → allowed
  const result = checkBalanceSufficiency(account, 5)
  assert.equal(result.allowed, true)
  assert.equal(result.balance, 20)
})
