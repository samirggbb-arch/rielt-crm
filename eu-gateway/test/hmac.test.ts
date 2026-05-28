import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createHmac } from 'node:crypto'
import { verifySignature, isTimestampFresh, signMessage, toBodyString } from '../src/hmac.js'

const SECRET = 'test-secret-32-bytes-minimum-len'

function freshTimestamp(): string {
  return Math.floor(Date.now() / 1000).toString()
}

function staleTimestamp(ageSeconds: number): string {
  return Math.floor(Date.now() / 1000 - ageSeconds).toString()
}

// ── isTimestampFresh ──────────────────────────────────────────────────────────

test('isTimestampFresh — current timestamp — returns true', () => {
  assert.equal(isTimestampFresh(freshTimestamp(), 300), true)
})

test('isTimestampFresh — 4 min old (240s) within 5 min tolerance — returns true', () => {
  assert.equal(isTimestampFresh(staleTimestamp(240), 300), true)
})

test('isTimestampFresh — 6 min old (360s) beyond 5 min tolerance — returns false', () => {
  assert.equal(isTimestampFresh(staleTimestamp(360), 300), false)
})

test('isTimestampFresh — exactly at tolerance boundary — returns true', () => {
  assert.equal(isTimestampFresh(staleTimestamp(300), 300), true)
})

test('isTimestampFresh — undefined — returns false', () => {
  assert.equal(isTimestampFresh(undefined, 300), false)
})

test('isTimestampFresh — empty string — returns false', () => {
  assert.equal(isTimestampFresh('', 300), false)
})

test('isTimestampFresh — non-numeric string — returns false', () => {
  assert.equal(isTimestampFresh('not-a-number', 300), false)
})

test('isTimestampFresh — zero — returns false', () => {
  assert.equal(isTimestampFresh('0', 300), false)
})

test('isTimestampFresh — negative number — returns false', () => {
  assert.equal(isTimestampFresh('-1', 300), false)
})

test('isTimestampFresh — far future (clock skew protection) — returns false', () => {
  const future = Math.floor(Date.now() / 1000 + 600).toString()
  assert.equal(isTimestampFresh(future, 300), false)
})

// ── signMessage ───────────────────────────────────────────────────────────────

test('signMessage — produces hex string of length 64', () => {
  const sig = signMessage('1234567890', '{"test":true}', SECRET)
  assert.equal(typeof sig, 'string')
  assert.equal(sig.length, 64)
  assert.match(sig, /^[0-9a-f]{64}$/)
})

test('signMessage — deterministic for same inputs', () => {
  const sig1 = signMessage('1234567890', '{"test":true}', SECRET)
  const sig2 = signMessage('1234567890', '{"test":true}', SECRET)
  assert.equal(sig1, sig2)
})

test('signMessage — different timestamp → different signature', () => {
  const sig1 = signMessage('1000000000', '{"test":true}', SECRET)
  const sig2 = signMessage('1000000001', '{"test":true}', SECRET)
  assert.notEqual(sig1, sig2)
})

test('signMessage — different body → different signature', () => {
  const sig1 = signMessage('1234567890', '{"a":1}', SECRET)
  const sig2 = signMessage('1234567890', '{"a":2}', SECRET)
  assert.notEqual(sig1, sig2)
})

test('signMessage — matches manual HMAC-SHA256(secret, timestamp + "." + body)', () => {
  const timestamp = '1748380000'
  const body = '{"model":"claude-sonnet-4-6"}'
  const expected = createHmac('sha256', SECRET).update(`${timestamp}.${body}`).digest('hex')
  assert.equal(signMessage(timestamp, body, SECRET), expected)
})

// ── verifySignature ───────────────────────────────────────────────────────────

test('verifySignature — correct timestamp + body + sig — returns true', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6","max_tokens":300}'
  const sig = signMessage(timestamp, body, SECRET)
  assert.equal(verifySignature(timestamp, body, sig, SECRET), true)
})

test('verifySignature — wrong secret — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  const sig = signMessage(timestamp, body, SECRET)
  assert.equal(verifySignature(timestamp, body, sig, 'wrong-secret'), false)
})

test('verifySignature — body-only signature (old format, no timestamp) — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  // Old (broken) format: sign body alone without timestamp
  const oldSig = createHmac('sha256', SECRET).update(body).digest('hex')
  assert.equal(verifySignature(timestamp, body, oldSig, SECRET), false,
    'signature computed without timestamp must be rejected')
})

test('verifySignature — tampered body — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  const sig = signMessage(timestamp, body, SECRET)
  assert.equal(verifySignature(timestamp, body + ' ', sig, SECRET), false)
})

test('verifySignature — tampered timestamp in sig but different in header — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  const sig = signMessage('9999999999', body, SECRET)  // signed with wrong timestamp
  assert.equal(verifySignature(timestamp, body, sig, SECRET), false)
})

test('verifySignature — undefined sig — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  assert.equal(verifySignature(timestamp, body, undefined, SECRET), false)
})

test('verifySignature — empty sig string — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  assert.equal(verifySignature(timestamp, body, '', SECRET), false)
})

test('verifySignature — truncated sig (length mismatch) — returns false', () => {
  const timestamp = freshTimestamp()
  const body = '{"model":"claude-sonnet-4-6"}'
  const sig = signMessage(timestamp, body, SECRET)
  assert.equal(verifySignature(timestamp, body, sig.slice(0, 32), SECRET), false)
})

// ── toBodyString — req.body normalization ─────────────────────────────────────
//
// Fastify with parseAs:'string' gives us the raw JSON wire bytes as a string.
// Without that parser, Fastify parses the JSON into a JS object. toBodyString
// handles both cases so the HMAC message is always the canonical JSON string.

test('toBodyString — string passthrough — returns the same string unchanged', () => {
  const raw = '{"model":"claude-sonnet-4-6","max_tokens":300}'
  assert.equal(toBodyString(raw), raw)
})

test('toBodyString — empty string — returns empty string', () => {
  assert.equal(toBodyString(''), '')
})

test('toBodyString — object — returns JSON.stringify of the object', () => {
  const obj = { model: 'claude-sonnet-4-6', max_tokens: 300 }
  assert.equal(toBodyString(obj), JSON.stringify(obj))
})

test('toBodyString — nested object — serializes correctly', () => {
  const obj = {
    model: 'claude-sonnet-4-6',
    messages: [{ role: 'user', content: 'test' }],
  }
  assert.equal(toBodyString(obj), JSON.stringify(obj))
})

test('toBodyString — number — returns JSON.stringify result', () => {
  assert.equal(toBodyString(42), '42')
})

test('toBodyString — null — returns "null"', () => {
  assert.equal(toBodyString(null), 'null')
})

test('toBodyString — verifySignature works when req.body arrives as parsed object', () => {
  // Simulates: backend serializes bodyStr, signs it; Fastify parses it to an object;
  // gateway calls toBodyString(req.body) → gets back the canonical JSON string → HMAC matches.
  const timestamp = freshTimestamp()
  const originalBodyStr = JSON.stringify({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    messages: [{ role: 'user', content: 'Иван ищет 2к' }],
  })
  // Backend signs the original serialized string
  const sig = signMessage(timestamp, originalBodyStr, SECRET)

  // Fastify parses the body to a JS object (without parseAs:'string')
  const parsedObject = JSON.parse(originalBodyStr)

  // Gateway calls toBodyString on the parsed object — must recover the original string
  const recovered = toBodyString(parsedObject)

  // The recovered string must verify against the backend's signature
  assert.equal(
    verifySignature(timestamp, recovered, sig, SECRET),
    true,
    'toBodyString(parsedObject) must produce a string that verifies against the backend signature',
  )
})

// ── Cross-side verification: backend format matches gateway format ─────────────
//
// The backend computes: createHmac('sha256', secret).update(timestamp + "." + body)
// The gateway verifies: verifySignature(timestamp, body, sig, secret)
// These must produce the same result for the same inputs.

test('cross-side: backend-style signing → gateway verifySignature — passes', () => {
  const timestamp = freshTimestamp()
  const body = JSON.stringify({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    messages: [{ role: 'user', content: 'test' }],
  })
  // Simulate what backend/src/services/claude.service.ts computeGatewaySignature does:
  const backendSig = createHmac('sha256', SECRET).update(`${timestamp}.${body}`).digest('hex')
  // Gateway verifies using verifySignature:
  assert.equal(verifySignature(timestamp, body, backendSig, SECRET), true,
    'backend-computed signature must pass gateway verification')
})
