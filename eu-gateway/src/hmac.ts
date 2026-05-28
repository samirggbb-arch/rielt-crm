import { createHmac, timingSafeEqual } from 'node:crypto'

// Signing format: HMAC-SHA256(secret, timestamp + "." + rawBody)
// timestamp = Unix seconds as decimal string (Math.floor(Date.now() / 1000))
// rawBody   = exact byte-for-byte request body string (not re-serialized)
// This binds the signature to a specific point in time — prevents replay attacks.

export function verifySignature(
  timestamp: string,
  body: string,
  sig: string | undefined,
  secret: string,
): boolean {
  if (!sig) return false
  const message = `${timestamp}.${body}`
  const expected = createHmac('sha256', secret).update(message).digest('hex')
  const a = Buffer.from(expected, 'hex')
  const b = Buffer.from(sig, 'hex')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

// Returns false if timestamp is missing, non-numeric, or older than toleranceSec.
// Uses Math.abs to also reject far-future timestamps (clock skew protection).
export function isTimestampFresh(timestamp: string | undefined, toleranceSec: number): boolean {
  if (!timestamp) return false
  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || ts <= 0) return false
  const ageSec = Math.floor(Date.now() / 1000) - ts
  return Math.abs(ageSec) <= toleranceSec
}

export function signMessage(timestamp: string, body: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')
}

// Derive a stable string from whatever Fastify puts in req.body.
// With addContentTypeParser({ parseAs: 'string' }), Fastify keeps the raw wire bytes
// as a string. If that parser is absent or bypassed, req.body is a parsed object.
// Either way we need the same JSON string the backend signed.
// JSON.stringify preserves insertion order (JS object literals maintain key order in V8),
// so this is deterministic for the objects we send.
export function toBodyString(body: unknown): string {
  return typeof body === 'string' ? body : JSON.stringify(body)
}
