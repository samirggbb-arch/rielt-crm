import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeProviderCost } from '../src/services/aiProviderCost.service'

test('computeProviderCost — sonnet — known model returns correct USD cost', () => {
  const result = computeProviderCost('claude-sonnet-4-6', 1_000_000, 1_000_000)
  // input: $3/1M + output: $15/1M = $18
  assert.strictEqual(result.costUsd, 18)
  assert.strictEqual(result.isEstimated, false)
})

test('computeProviderCost — haiku — correct per-token pricing', () => {
  const result = computeProviderCost('claude-haiku-4-5-20251001', 500_000, 500_000)
  // input: 0.5M * $0.80/1M = $0.40; output: 0.5M * $4/1M = $2.00 => $2.40
  assert.ok(Math.abs(result.costUsd - 2.40) < 1e-9)
  assert.strictEqual(result.isEstimated, false)
})

test('computeProviderCost — opus — correct per-token pricing', () => {
  const result = computeProviderCost('claude-opus-4-7', 1_000_000, 0)
  // input only: $15/1M
  assert.strictEqual(result.costUsd, 15)
  assert.strictEqual(result.isEstimated, false)
})

test('computeProviderCost — unknown model — falls back to sonnet prices, isEstimated true', () => {
  const result = computeProviderCost('claude-unknown-model', 1_000_000, 0)
  // fallback = sonnet input price: $3/1M
  assert.strictEqual(result.costUsd, 3)
  assert.strictEqual(result.isEstimated, true)
})

test('computeProviderCost — costRub uses AI_USD_RUB_RATE env var', () => {
  const saved = process.env.AI_USD_RUB_RATE
  process.env.AI_USD_RUB_RATE = '100'
  try {
    const result = computeProviderCost('claude-sonnet-4-6', 0, 1_000_000)
    // output only: $15 * 100 = 1500 RUB
    assert.strictEqual(result.costRub, 1500)
  } finally {
    if (saved === undefined) delete process.env.AI_USD_RUB_RATE
    else process.env.AI_USD_RUB_RATE = saved
  }
})
