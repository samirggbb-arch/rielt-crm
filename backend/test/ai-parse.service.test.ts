import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkBalanceSufficiency,
  type AccountSnapshot,
} from '../src/services/ai-credits.service'

// ── Coin charge gate — pure balance-check tests ───────────────────────────────
//
// parseLeadTextFromTelegram calls checkAiBalance BEFORE calling the provider.
// checkAiBalance uses checkBalanceSufficiency internally. These tests verify
// that all "skip provider" cases return allowed:false, and the "proceed" case
// returns allowed:true.
//
// The spend path (spendAiCredits) is guarded by parseLeadText returning
// aiUsed:true, which only happens when the Anthropic API key is present AND
// the provider call succeeds. The "no API key → aiUsed:false" case is
// tested in the second section below.

test('insufficient Coins (no account) — balance check fails — provider must be skipped', () => {
  const result = checkBalanceSufficiency(null, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'no_account')
  assert.equal(result.balance, 0)
})

test('insufficient Coins (monthly exhausted, no purchased) — balance check fails — provider must be skipped', () => {
  const snap: AccountSnapshot = {
    monthlyCreditsLimit: 10,
    monthlyCreditsUsed: 10,
    purchasedCreditsBalance: 0,
    isAiBlocked: false,
  }
  const result = checkBalanceSufficiency(snap, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'insufficient_credits')
})

test('insufficient Coins (0 limit, 0 purchased) — balance check fails — provider must be skipped', () => {
  const snap: AccountSnapshot = {
    monthlyCreditsLimit: 0,
    monthlyCreditsUsed: 0,
    purchasedCreditsBalance: 0,
    isAiBlocked: false,
  }
  const result = checkBalanceSufficiency(snap, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'insufficient_credits')
})

test('ai_blocked — balance check fails — provider must be skipped', () => {
  const snap: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 0,
    purchasedCreditsBalance: 100,
    isAiBlocked: true,
  }
  const result = checkBalanceSufficiency(snap, 1)
  assert.equal(result.allowed, false)
  assert.equal(result.reason, 'ai_blocked')
})

test('sufficient monthly Coins — balance check passes — provider call is attempted', () => {
  const snap: AccountSnapshot = {
    monthlyCreditsLimit: 250,
    monthlyCreditsUsed: 0,
    purchasedCreditsBalance: 0,
    isAiBlocked: false,
  }
  const result = checkBalanceSufficiency(snap, 1)
  assert.equal(result.allowed, true)
  assert.equal(result.reason, undefined)
})

test('sufficient purchased Coins only — balance check passes — provider call is attempted', () => {
  const snap: AccountSnapshot = {
    monthlyCreditsLimit: 5,
    monthlyCreditsUsed: 5,
    purchasedCreditsBalance: 10,
    isAiBlocked: false,
  }
  const result = checkBalanceSufficiency(snap, 1)
  assert.equal(result.allowed, true)
})

// ── Fallback parse — no API key — no Coin charge ──────────────────────────────
//
// When ANTHROPIC_API_KEY is not set, parseLeadText returns aiUsed:false.
// parseLeadTextFromTelegram only calls spendAiCredits when aiUsed === true,
// so no Coin is spent on fallback parse.

test('parseLeadText — no API key — returns aiUsed:false — no Coin charge path', async (t) => {
  const saved = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  t.after(() => { if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved })

  const { parseLeadText } = await import('../src/services/claude.service')
  const result = await parseLeadText('user-test-1', 'Иван ищет 2к, бюджет 80 тыс, центр')

  assert.equal(result.aiUsed, false, 'aiUsed must be false when API key is absent (no Coin charged)')
  assert.equal(result.model, 'local-fallback')
  assert.equal(result.tokensUsed, 0)
  assert.equal(result.inputTokens, 0)
  assert.equal(result.outputTokens, 0)
  assert.ok(result.parsed, 'fallback parse result must be present')
})

test('parseLeadText — no API key — fallback parser extracts fields without AI', async (t) => {
  const saved = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  t.after(() => { if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved })

  const { parseLeadText } = await import('../src/services/claude.service')

  const r1 = await parseLeadText('user-test-2', 'до 80 тыс, 2к, кошка')
  assert.equal(r1.aiUsed, false)
  assert.notEqual(r1.parsed.budget_max, null, 'budget extracted by fallback')
  assert.equal(r1.parsed.rooms, 2, 'rooms extracted by fallback')
  assert.equal(r1.parsed.pets, true, 'pets flag extracted by fallback')

  const r2 = await parseLeadText('user-test-3', 'Мария +7 912 345 67 89')
  assert.equal(r2.aiUsed, false)
  assert.notEqual(r2.parsed.phone, null, 'phone extracted by fallback')
})

test('parseLeadText — no API key — notes field contains raw text', async (t) => {
  const saved = process.env.ANTHROPIC_API_KEY
  delete process.env.ANTHROPIC_API_KEY
  t.after(() => { if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved })

  const { parseLeadText } = await import('../src/services/claude.service')
  const rawText = 'Ищу 3к в Невском районе'
  const result = await parseLeadText('user-test-4', rawText)

  assert.equal(result.aiUsed, false)
  assert.equal(result.parsed.notes, rawText)
})
