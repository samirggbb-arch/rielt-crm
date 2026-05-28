import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'

// ── computeGatewaySignature — signing format contract ─────────────────────────
//
// Both the RU backend (claude.service.ts) and EU gateway (hmac.ts) must use
// the identical signing message:  timestamp + "." + rawBody
// HMAC-SHA256(sharedSecret, message) → hex string
//
// This test file verifies:
//   1. computeGatewaySignature produces the correct format
//   2. The format matches what eu-gateway/src/hmac.ts verifySignature expects
//   3. The old body-only format is different (ensuring the fix is real)

test('computeGatewaySignature — produces hex string of length 64', async () => {
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const sig = computeGatewaySignature('1748380000', '{"test":true}', 'secret')
  assert.equal(typeof sig, 'string')
  assert.equal(sig.length, 64)
  assert.match(sig, /^[0-9a-f]{64}$/)
})

test('computeGatewaySignature — matches HMAC-SHA256(secret, timestamp + "." + body)', async () => {
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const timestamp = '1748380000'
  const body = '{"model":"claude-sonnet-4-6","max_tokens":300}'
  const secret = 'test-shared-secret'
  const expected = createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
  assert.equal(computeGatewaySignature(timestamp, body, secret), expected)
})

test('computeGatewaySignature — deterministic for same inputs', async () => {
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const sig1 = computeGatewaySignature('1748380000', '{"test":true}', 'secret')
  const sig2 = computeGatewaySignature('1748380000', '{"test":true}', 'secret')
  assert.equal(sig1, sig2)
})

test('computeGatewaySignature — different timestamp → different signature', async () => {
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const sig1 = computeGatewaySignature('1748380000', '{"test":true}', 'secret')
  const sig2 = computeGatewaySignature('1748380001', '{"test":true}', 'secret')
  assert.notEqual(sig1, sig2, 'timestamp is part of the signed message')
})

test('computeGatewaySignature — different body → different signature', async () => {
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const sig1 = computeGatewaySignature('1748380000', '{"a":1}', 'secret')
  const sig2 = computeGatewaySignature('1748380000', '{"a":2}', 'secret')
  assert.notEqual(sig1, sig2)
})

test('computeGatewaySignature — old body-only format produces different result', async () => {
  // Regression guard: the old (broken) format signed rawBody alone.
  // If this test fails, it means we regressed to the old format.
  const { computeGatewaySignature } = await import('../src/services/claude.service')
  const timestamp = '1748380000'
  const body = '{"model":"claude-sonnet-4-6"}'
  const secret = 'test-secret'
  const newSig = computeGatewaySignature(timestamp, body, secret)
  const oldSig = createHmac('sha256', secret).update(body).digest('hex')
  assert.notEqual(newSig, oldSig,
    'new signature (with timestamp) must differ from old body-only signature')
})

// ── parseLeadText — fallback path when gateway env is absent ──────────────────
//
// When neither AI_GATEWAY_URL nor ANTHROPIC_API_KEY is set, parseLeadText
// must return aiUsed:false without spending any Comisio Coins.

test('parseLeadText — no gateway URL and no API key — returns aiUsed:false', async (t) => {
  const savedUrl = process.env.AI_GATEWAY_URL
  const savedSecret = process.env.AI_GATEWAY_SHARED_SECRET
  const savedKey = process.env.ANTHROPIC_API_KEY
  delete process.env.AI_GATEWAY_URL
  delete process.env.AI_GATEWAY_SHARED_SECRET
  delete process.env.ANTHROPIC_API_KEY
  t.after(() => {
    if (savedUrl !== undefined) process.env.AI_GATEWAY_URL = savedUrl
    if (savedSecret !== undefined) process.env.AI_GATEWAY_SHARED_SECRET = savedSecret
    if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey
  })

  // Re-import to pick up cleared env — note: module caching means env is read at call time
  const { parseLeadText } = await import('../src/services/claude.service')
  const result = await parseLeadText('user-gw-test-1', 'Иван ищет 2к, бюджет 80 тыс')

  assert.equal(result.aiUsed, false, 'aiUsed must be false — no provider configured')
  assert.equal(result.model, 'local-fallback')
  assert.equal(result.tokensUsed, 0)
})

test('parseLeadText — gateway URL set but no secret — returns aiUsed:false (falls through to direct if ANTHROPIC_API_KEY absent)', async (t) => {
  const savedUrl = process.env.AI_GATEWAY_URL
  const savedSecret = process.env.AI_GATEWAY_SHARED_SECRET
  const savedKey = process.env.ANTHROPIC_API_KEY
  process.env.AI_GATEWAY_URL = 'https://ai-gateway.example.com'
  delete process.env.AI_GATEWAY_SHARED_SECRET
  delete process.env.ANTHROPIC_API_KEY
  t.after(() => {
    if (savedUrl !== undefined) process.env.AI_GATEWAY_URL = savedUrl
    else delete process.env.AI_GATEWAY_URL
    if (savedSecret !== undefined) process.env.AI_GATEWAY_SHARED_SECRET = savedSecret
    if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey
  })

  const { parseLeadText } = await import('../src/services/claude.service')
  const result = await parseLeadText('user-gw-test-2', 'Мария 2к Невский 85 тыс')

  // gateway URL set but no secret → gateway path skipped; no direct key → fallback
  assert.equal(result.aiUsed, false)
  assert.equal(result.model, 'local-fallback')
})
