'use strict'

// TELEGRAM-OUTBOX-RETRY-1 — PURE helpers for the outbound outbox: classify a send
// error as transient (retry) vs permanent (fail), and shape the secret-safe preview
// + the exact resend body. No network, no secrets (the resend body is the bot's OWN
// outgoing message — it never contains the token/headers).

const NETWORK_CODES = new Set([
  'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED',
])

/**
 * Classify an outbound Telegram error.
 * @returns {{ kind: 'transient'|'permanent', code: string }}
 * transient → retry with backoff (429 / 5xx / network). permanent → fail (403 blocked,
 * 400 bad request, 401 unauthorized). Unknown / no-status (network) → transient.
 */
function classifyOutboundError(err) {
  const code = err && (err.code || (err.cause && err.cause.code))
  if (code && NETWORK_CODES.has(code)) return { kind: 'transient', code: 'NETWORK' }
  const status = err && (err.statusCode ?? err.status)
  if (typeof status === 'number') {
    if (status === 429) return { kind: 'transient', code: 'RATE_LIMIT' }
    if (status >= 500) return { kind: 'transient', code: 'SERVER' }
    if (status === 401) return { kind: 'permanent', code: 'UNAUTHORIZED' }
    if (status === 403) return { kind: 'permanent', code: 'FORBIDDEN' }
    if (status === 400) return { kind: 'permanent', code: 'BAD_REQUEST' }
    if (status === 404) return { kind: 'permanent', code: 'NOT_FOUND' }
    if (status >= 400) return { kind: 'permanent', code: `HTTP_${status}` }
  }
  // No status (fetch threw) / unrecognized → transient; bounded attempts cap it.
  return { kind: 'transient', code: 'UNKNOWN' }
}

/** Truncate + redact token-like substrings for the stored preview (never the resend body). */
function previewOf(text, max = 400) {
  return String(text || '')
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, 'bot***:***')
    .replace(/[A-Za-z0-9_-]{30,}/g, '***')
    .slice(0, max)
}

/** Build the exact sendMessage resend body (no token — that lives in the URL/headers). */
function buildSendBody(chatId, text, extra = {}) {
  return {
    method: 'sendMessage',
    body: { chat_id: String(chatId), text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra },
  }
}

module.exports = { classifyOutboundError, previewOf, buildSendBody, NETWORK_CODES }
